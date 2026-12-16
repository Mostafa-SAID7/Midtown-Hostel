import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq, sql } from 'drizzle-orm';
import { adminAuth } from '../../lib/firebase-admin.ts';
import { db } from '../../db/index.ts';
import { auditLogs, permissions, rolePermissions, roles, users } from '../../db/schema.ts';
import { ensureDatabaseSeeded } from '../seed/seedData.ts';

export interface AuthUserContext {
  id: number;
  uid: string;
  email: string;
  fullName: string | null;
  roleSlug: string;
  roleNameEn: string;
  roleNameAr: string;
  permissions: string[];
}

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  staffUser?: AuthUserContext;
}

async function syncAndLoadStaffUser(decoded: DecodedIdToken): Promise<AuthUserContext> {
  await ensureDatabaseSeeded();

  const uid = decoded.uid;
  const email = (decoded.email ?? '').trim().toLowerCase();
  const fullName = typeof decoded.name === 'string' ? decoded.name.trim() : null;
  if (!email || decoded.email_verified !== true) {
    throw new Error('EMAIL_NOT_VERIFIED');
  }

  // Serialize first-owner bootstrap. Never infer ownership from the order of first login.
  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(74190231)`);

    const [existing] = await tx.select().from(users).where(eq(users.uid, uid)).limit(1);
    const ownerEmail = (process.env['ADMIN_OWNER_EMAIL'] ?? '').trim().toLowerCase();
    if (existing) {
      const isConfiguredOwner = Boolean(ownerEmail) && email === ownerEmail;
      const [superAdminRole] = await tx.select().from(roles).where(eq(roles.slug, 'super_admin')).limit(1);
      const [receptionistRole] = await tx.select().from(roles).where(eq(roles.slug, 'receptionist')).limit(1);
      let roleId = existing.roleId;
      let shouldAuditBootstrap = false;

      // An already-provisioned account may claim the one-time owner role only through
      // the exact configured, Firebase-verified owner email and while no owner exists.
      if (isConfiguredOwner && superAdminRole && existing.roleId !== superAdminRole.id) {
        const [ownerCount] = await tx.select({ count: sql<number>`count(*)::int` })
          .from(users).where(eq(users.roleId, superAdminRole.id));
        if ((ownerCount?.count ?? 0) === 0) {
          roleId = superAdminRole.id;
          shouldAuditBootstrap = true;
        }
      }
      await tx.update(users).set({
        email,
        fullName: fullName || existing.fullName,
        roleId,
        lastLoginAt: new Date(),
        updatedAt: new Date(),
      }).where(eq(users.uid, uid));
      if (shouldAuditBootstrap && superAdminRole) {
        await tx.insert(auditLogs).values({
          actorUserId: existing.id,
          actorEmail: email,
          action: 'super_admin_bootstrapped',
          entityType: 'user',
          entityId: String(existing.id),
          metadata: { uid, bootstrap: 'ADMIN_OWNER_EMAIL', emailVerified: true, existingAccount: true },
        });
      }
      return;
    }

    const [superAdminRole] = await tx.select().from(roles).where(eq(roles.slug, 'super_admin')).limit(1);
    const [receptionistRole] = await tx.select().from(roles).where(eq(roles.slug, 'receptionist')).limit(1);

    // Missing owner configuration is deliberately non-privileged: new users remain receptionists.
    let assignedRoleId = receptionistRole?.id ?? null;
    const isConfiguredOwner = Boolean(ownerEmail) && email === ownerEmail;
    if (isConfiguredOwner) {
      if (!superAdminRole) throw new Error('SUPER_ADMIN_ROLE_NOT_CONFIGURED');
      const [ownerCount] = await tx.select({ count: sql<number>`count(*)::int` })
        .from(users).where(eq(users.roleId, superAdminRole.id));
      if ((ownerCount?.count ?? 0) > 0) {
        throw new Error('OWNER_ALREADY_BOOTSTRAPPED');
      }
      assignedRoleId = superAdminRole.id;
    }

    const [created] = await tx.insert(users).values({
      uid,
      email,
      fullName,
      roleId: assignedRoleId,
      isActive: true,
      lastLoginAt: new Date(),
    }).onConflictDoNothing({ target: users.uid }).returning();

    // A concurrent insert for this UID is safe; the advisory lock serializes owner bootstrap.
    if (created && isConfiguredOwner && superAdminRole) {
      await tx.insert(auditLogs).values({
        actorUserId: created.id,
        actorEmail: email,
        action: 'super_admin_bootstrapped',
        entityType: 'user',
        entityId: String(created.id),
        metadata: { uid, bootstrap: 'ADMIN_OWNER_EMAIL', emailVerified: true },
      });
    }
  });

  const userRows = await db.select({
    id: users.id,
    uid: users.uid,
    email: users.email,
    fullName: users.fullName,
    isActive: users.isActive,
    roleId: roles.id,
    roleSlug: roles.slug,
    roleNameEn: roles.nameEn,
    roleNameAr: roles.nameAr,
  }).from(users)
    .leftJoin(roles, eq(users.roleId, roles.id))
    .where(eq(users.uid, uid))
    .limit(1);

  const u = userRows[0];
  if (!u || !u.isActive) throw new Error('ACCOUNT_DISABLED');

  let permCodes: string[] = [];
  if (u.roleId) {
    const permRows = await db.select({ code: permissions.code })
      .from(rolePermissions)
      .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
      .where(eq(rolePermissions.roleId, u.roleId));
    permCodes = permRows.map((p) => p.code);
  }

  return {
    id: u.id,
    uid: u.uid,
    email: u.email,
    fullName: u.fullName,
    roleSlug: u.roleSlug ?? 'receptionist',
    roleNameEn: u.roleNameEn ?? 'Receptionist',
    roleNameAr: u.roleNameAr ?? 'موظف استقبال',
    permissions: permCodes,
  };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing bearer token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty token' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (decoded.email_verified !== true || !decoded.email?.trim()) {
      res.status(403).json({ error: 'A verified email address is required.' });
      return;
    }
    req.firebaseUser = decoded;
    req.staffUser = await syncAndLoadStaffUser(decoded);
    next();
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Invalid token';
    if (msg === 'ACCOUNT_DISABLED') {
      res.status(403).json({ error: 'Account is disabled by administrator.' });
      return;
    }
    if (msg === 'OWNER_ALREADY_BOOTSTRAPPED' || msg === 'SUPER_ADMIN_ROLE_NOT_CONFIGURED') {
      res.status(403).json({ error: 'Owner bootstrap is unavailable. Contact the configured administrator.' });
      return;
    }
    console.error('Auth verification error:', err);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired session token' });
  }
};

export const requirePermission = (permissionCode: string) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    const user = req.staffUser;
    if (!user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (
      user.roleSlug === 'super_admin' ||
      user.roleSlug === 'hotel_owner' ||
      user.permissions.includes(permissionCode)
    ) {
      next();
      return;
    }
    res.status(403).json({
      error: `Forbidden: Missing required permission '${permissionCode}'`,
    });
  };
};
