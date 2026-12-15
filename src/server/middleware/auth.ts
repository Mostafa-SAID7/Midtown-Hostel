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
  const email = (decoded.email ?? '').toLowerCase();
  const fullName = typeof decoded.name === 'string' ? decoded.name : null;

  const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);

  if (existing.length === 0) {
    const ownerEmailEnv = (process.env['ADMIN_OWNER_EMAIL'] ?? '').trim().toLowerCase();
    const superAdminRole = await db
      .select()
      .from(roles)
      .where(eq(roles.slug, 'super_admin'))
      .limit(1);
    const receptionistRole = await db
      .select()
      .from(roles)
      .where(eq(roles.slug, 'receptionist'))
      .limit(1);

    let assignedRoleId = receptionistRole[0]?.id ?? null;

    if (superAdminRole[0]) {
      if (ownerEmailEnv && email === ownerEmailEnv) {
        assignedRoleId = superAdminRole[0].id;
      } else {
        const superAdminsCount = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(users)
          .where(eq(users.roleId, superAdminRole[0].id));
        if ((superAdminsCount[0]?.count ?? 0) === 0) {
          assignedRoleId = superAdminRole[0].id;
        }
      }
    }

    const inserted = await db
      .insert(users)
      .values({
        uid,
        email,
        fullName,
        roleId: assignedRoleId,
        isActive: true,
        lastLoginAt: new Date(),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          fullName,
          lastLoginAt: new Date(),
          updatedAt: new Date(),
        },
      })
      .returning();

    if (inserted[0] && assignedRoleId === superAdminRole[0]?.id) {
      await db.insert(auditLogs).values({
        actorUserId: inserted[0].id,
        actorEmail: email,
        action: 'super_admin_claimed',
        entityType: 'user',
        entityId: String(inserted[0].id),
        metadata: { email },
      });
    }
  } else {
    await db
      .update(users)
      .set({
        email,
        fullName: fullName ?? existing[0].fullName,
        lastLoginAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(users.uid, uid));
  }

  const userRows = await db
    .select({
      id: users.id,
      uid: users.uid,
      email: users.email,
      fullName: users.fullName,
      isActive: users.isActive,
      roleId: roles.id,
      roleSlug: roles.slug,
      roleNameEn: roles.nameEn,
      roleNameAr: roles.nameAr,
    })
    .from(users)
    .leftJoin(roles, eq(users.roleId, roles.id))
    .where(eq(users.uid, uid))
    .limit(1);

  const u = userRows[0];
  if (!u || !u.isActive) {
    throw new Error('ACCOUNT_DISABLED');
  }

  let permCodes: string[] = [];
  if (u.roleId) {
    const permRows = await db
      .select({ code: permissions.code })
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
    req.firebaseUser = decoded;
    req.staffUser = await syncAndLoadStaffUser(decoded);
    next();
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Invalid token';
    if (msg === 'ACCOUNT_DISABLED') {
      res.status(403).json({ error: 'Account is disabled by administrator.' });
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
