import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { Router } from 'express';
import multer from 'multer';
import { and, asc, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  auditLogs,
  bookingRooms,
  bookings,
  bookingStatusHistory,
  contactMessages,
  contentPages,
  facilities,
  faqs,
  guests,
  hotels,
  mediaAssets,
  payments,
  permissions,
  pricingRules,
  promotions,
  refunds,
  reviews,
  rolePermissions,
  roles,
  roomImages,
  roomRates,
  rooms,
  roomTypes,
  sourceOfTruthRecords,
  users,
} from '../../db/schema.ts';
import { type AuthRequest, requireAuth, requirePermission } from '../middleware/auth.ts';
import { ACTIVE_BOOKING_STATUSES } from '../modules/pricingEngine.ts';
import { assignPhysicalRoomToBooking } from '../modules/bookingService.ts';
import { BLOCKED_HOUSEKEEPING_STATUSES, BLOCKED_ROOM_STATUSES } from '../modules/inventory.ts';
import { channelManagerAdapter, getPaymentProvider } from '../modules/paymentAndChannelAdapters.ts';
import { putStoredObject } from '../modules/mediaStorage.ts';
import { IMAGE_EXTENSIONS, declaredTypeMatchesContent, sniffImageType } from '../modules/imageValidation.ts';

export const adminRouter = Router();

const UPLOADS_DIR = path.resolve(process.cwd(), 'public', 'uploads');

function ensureUploadsDir() {
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const upload = multer({
  // Memory storage on purpose: the bytes are checked before anything is persisted, and
  // production writes them to object storage rather than the container's disk.
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(new Error('Only JPEG, PNG, and WebP images are permitted.'));
      return;
    }
    cb(null, true);
  },
});

/** Local development only: production must not depend on the container's filesystem. */
function writeUploadToLocalDisk(fileName: string, body: Buffer): string {
  ensureUploadsDir();
  const target = path.join(UPLOADS_DIR, fileName);
  fs.writeFileSync(target, body);
  return target;
}

function sanitizeCsvCell(val: unknown): string {
  const s = String(val ?? '');
  const trimmed = s.replace(/\r?\n/g, ' ');
  const safe = /^[=+\-@]/.test(trimmed) ? `'${trimmed}` : trimmed;
  return `"${safe.replace(/"/g, '""')}"`;
}

async function logAudit(
  req: AuthRequest,
  action: string,
  entityType: string,
  entityId?: string | number,
  metadata?: Record<string, unknown>,
) {
  await db.insert(auditLogs).values({
    actorUserId: req.staffUser?.id ?? null,
    actorEmail: req.staffUser?.email ?? null,
    action,
    entityType,
    entityId: entityId !== undefined ? String(entityId) : null,
    metadata: metadata ?? null,
    ipAddress: req.ip || null,
  });
}

adminRouter.use(requireAuth);

// 1. Current Staff Profile & Permissions
adminRouter.get('/me', (req: AuthRequest, res) => {
  res.json({ user: req.staffUser });
});

// 2. Dashboard Overview KPIs & Detailed Analytics (strictly derived from PostgreSQL)
adminRouter.get('/overview', requirePermission('dashboard:read'), async (req, res) => {
  try {
    const rangeParam = typeof req.query.range === 'string' ? req.query.range : '14d';
    const todayDate = new Date();
    const today = todayDate.toISOString().slice(0, 10);

    const [hotel] = await db.select().from(hotels).limit(1);
    const allRooms = await db.select().from(rooms).where(eq(rooms.hotelId, hotel.id));
    const activeRooms = allRooms.filter((r) => r.status !== 'archived');
    const usableRooms = activeRooms.filter((r) => r.status !== 'out_of_service');
    const allRoomTypes = await db
      .select()
      .from(roomTypes)
      .where(eq(roomTypes.hotelId, hotel.id))
      .orderBy(asc(roomTypes.displayOrder));

    const allBookings = await db
      .select({
        booking: bookings,
        guestName: guests.fullName,
        guestEmail: guests.email,
      })
      .from(bookings)
      .innerJoin(guests, eq(bookings.guestId, guests.id))
      .orderBy(desc(bookings.createdAt));

    const allBookingRooms = await db.select().from(bookingRooms);
    const bookingById = new Map(allBookings.map((b) => [b.booking.id, b.booking]));

    const todaysArrivals = allBookings.filter(
      (b) => b.booking.checkInDate === today && b.booking.status !== 'cancelled',
    );
    const todaysDepartures = allBookings.filter(
      (b) => b.booking.checkOutDate === today && b.booking.status !== 'cancelled',
    );

    const occupiedTodayRows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(bookingRooms)
      .innerJoin(bookings, eq(bookingRooms.bookingId, bookings.id))
      .where(
        and(
          inArray(bookings.status, ACTIVE_BOOKING_STATUSES),
          lte(bookings.checkInDate, today),
          gtSqlDate(today),
        ),
      );

    const occupiedCount = occupiedTodayRows[0]?.count ?? 0;
    const totalUsable = usableRooms.length;
    const occupancyRate = totalUsable > 0 ? Number(((occupiedCount / totalUsable) * 100).toFixed(1)) : 0;

    const pendingCount = allBookings.filter((b) => b.booking.status === 'pending_confirmation').length;
    const confirmedCount = allBookings.filter((b) =>
      ['confirmed', 'checked_in', 'checked_out'].includes(b.booking.status),
    ).length;
    const cancelledCount = allBookings.filter((b) => b.booking.status === 'cancelled').length;

    const revenueBookings = allBookings.filter(
      (b) => b.booking.status !== 'cancelled' && b.booking.totalAmount !== null,
    );
    const totalRevenue = revenueBookings.reduce((s, b) => s + Number(b.booking.totalAmount || 0), 0);
    const totalSoldNights = revenueBookings.reduce(
      (s, b) => s + b.booking.nights * b.booking.roomsCount,
      0,
    );
    const adr = totalSoldNights > 0 ? Number((totalRevenue / totalSoldNights).toFixed(2)) : null;
    const revpar =
      totalUsable > 0 && totalRevenue > 0
        ? Number((totalRevenue / totalUsable).toFixed(2))
        : null;

    // Build daily analytics series according to selected horizon
    let startOffset = -9;
    let totalDays = 14;
    if (rangeParam === 'upcoming14d') {
      startOffset = 0;
      totalDays = 14;
    } else if (rangeParam === '30d') {
      startOffset = -20;
      totalDays = 30;
    }

    const dailySeries: Array<{
      date: string;
      label: string;
      bookings: number;
      checkIns: number;
      checkOuts: number;
      occupiedUnits: number;
      occupancyRate: number;
      revenue: number;
    }> = [];

    for (let i = 0; i < totalDays; i++) {
      const d = new Date(todayDate);
      d.setUTCDate(d.getUTCDate() + startOffset + i);
      const iso = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

      const checkIns = allBookings.filter(
        (b) => b.booking.checkInDate === iso && b.booking.status !== 'cancelled',
      ).length;
      const checkOuts = allBookings.filter(
        (b) => b.booking.checkOutDate === iso && b.booking.status !== 'cancelled',
      ).length;
      const createdOnDay = allBookings.filter(
        (b) => b.booking.createdAt.toISOString().slice(0, 10) === iso,
      ).length;

      let occupiedUnits = 0;
      let dayRevenue = 0;
      for (const { booking } of allBookings) {
        if (booking.status === 'cancelled' || booking.status === 'no_show' || booking.status === 'expired') {
          continue;
        }
        if (booking.checkInDate <= iso && iso < booking.checkOutDate) {
          if (ACTIVE_BOOKING_STATUSES.includes(booking.status as any) || booking.status === 'checked_out') {
            occupiedUnits += booking.roomsCount;
          }
          if (booking.totalAmount !== null) {
            dayRevenue += Number(booking.totalAmount) / Math.max(1, booking.nights);
          }
        }
      }

      dailySeries.push({
        date: iso,
        label,
        bookings: Math.max(checkIns, createdOnDay),
        checkIns,
        checkOuts,
        occupiedUnits,
        occupancyRate: totalUsable > 0 ? Math.min(100, Number(((occupiedUnits / totalUsable) * 100).toFixed(1))) : 0,
        revenue: Number(dayRevenue.toFixed(2)),
      });
    }

    // Status distribution
    const statusMap = new Map<string, { status: string; count: number; revenue: number }>();
    for (const { booking } of allBookings) {
      const cur = statusMap.get(booking.status) || { status: booking.status, count: 0, revenue: 0 };
      cur.count += 1;
      if (booking.totalAmount !== null && booking.status !== 'cancelled') {
        cur.revenue = Number((cur.revenue + Number(booking.totalAmount)).toFixed(2));
      }
      statusMap.set(booking.status, cur);
    }
    const statusBreakdown = Array.from(statusMap.values());

    // Source distribution
    const sourceMap = new Map<string, { source: string; count: number; revenue: number }>();
    for (const { booking } of allBookings) {
      const src = booking.sourceChannel || 'direct_web';
      const cur = sourceMap.get(src) || { source: src, count: 0, revenue: 0 };
      cur.count += 1;
      if (booking.totalAmount !== null && booking.status !== 'cancelled') {
        cur.revenue = Number((cur.revenue + Number(booking.totalAmount)).toFixed(2));
      }
      sourceMap.set(src, cur);
    }
    const sourceBreakdown = Array.from(sourceMap.values());

    // Room-type revenue & nights breakdown
    const roomTypeBreakdown = allRoomTypes.map((rt) => {
      const unitsCount = usableRooms.filter((r) => r.roomTypeId === rt.id).length;
      const matchingAllocs = allBookingRooms.filter((br) => br.roomTypeId === rt.id);
      let bookingsCount = 0;
      let nightsSold = 0;
      let rtRevenue = 0;
      for (const alloc of matchingAllocs) {
        const bk = bookingById.get(alloc.bookingId);
        if (!bk || bk.status === 'cancelled') continue;
        bookingsCount += 1;
        nightsSold += bk.nights;
        if (alloc.subtotalSnapshot !== null) {
          rtRevenue += Number(alloc.subtotalSnapshot);
        } else if (bk.totalAmount !== null) {
          rtRevenue += Number(bk.totalAmount) / Math.max(1, bk.roomsCount);
        }
      }
      return {
        roomTypeId: rt.id,
        slug: rt.slug,
        nameEn: rt.nameEn,
        nameAr: rt.nameAr,
        unitsCount,
        bookingsCount,
        nightsSold,
        revenue: Number(rtRevenue.toFixed(2)),
        baseRate: rt.baseRate !== null ? Number(rt.baseRate) : null,
      };
    });

    // Operational pulse counters
    const upcomingLimit = new Date(todayDate);
    upcomingLimit.setUTCDate(upcomingLimit.getUTCDate() + 7);
    const upcomingIso = upcomingLimit.toISOString().slice(0, 10);

    const upcomingBookings = allBookings.filter(
      (b) =>
        b.booking.status !== 'cancelled' &&
        b.booking.checkInDate >= today &&
        b.booking.checkInDate <= upcomingIso,
    );
    const upcoming7dArrivals = upcomingBookings.length;
    const projected7dRevenue = Number(
      upcomingBookings.reduce((s, b) => s + Number(b.booking.totalAmount || 0), 0).toFixed(2),
    );
    const avgLengthOfStay =
      allBookings.length > 0
        ? Number((allBookings.reduce((s, b) => s + b.booking.nights, 0) / allBookings.length).toFixed(1))
        : 0;

    const housekeepingSummary = {
      clean: activeRooms.filter((r) => r.housekeepingStatus === 'clean').length,
      dirty: activeRooms.filter((r) => r.housekeepingStatus === 'dirty').length,
      inspecting: activeRooms.filter((r) => r.housekeepingStatus === 'inspecting').length,
      maintenance: activeRooms.filter((r) => r.housekeepingStatus === 'maintenance').length,
    };

    const [unreadMessages, pendingReviews, guestTotals, refundTotals] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(contactMessages)
        .where(eq(contactMessages.status, 'new')),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(reviews)
        .where(eq(reviews.isApproved, false)),
      db.select({ count: sql<number>`count(*)::int` }).from(guests),
      db.select({ total: sql<string>`coalesce(sum(${refunds.amount}), 0)::text` }).from(refunds),
    ]);

    res.json({
      kpis: {
        totalBookings: allBookings.length,
        todaysArrivals: todaysArrivals.length,
        todaysDepartures: todaysDepartures.length,
        occupancyRate,
        availableRooms: Math.max(0, totalUsable - occupiedCount),
        totalUsableRooms: totalUsable,
        pendingReservations: pendingCount,
        confirmedReservations: confirmedCount,
        cancelledReservations: cancelledCount,
        totalRevenue: Number(totalRevenue.toFixed(2)),
        currency: hotel.defaultCurrency,
        adr,
        revpar,
        unreadContactMessages: unreadMessages[0]?.count ?? 0,
      },
      analytics: {
        range: rangeParam,
        dailySeries,
        statusBreakdown,
        sourceBreakdown,
        roomTypeBreakdown,
        pulse: {
          avgLengthOfStay,
          pendingReviewsCount: pendingReviews[0]?.count ?? 0,
          totalGuestsCount: guestTotals[0]?.count ?? 0,
          totalRefunded: Number(Number(refundTotals[0]?.total || 0).toFixed(2)),
          upcoming7dArrivals,
          projected7dRevenue,
        },
      },
      housekeepingSummary,
      arrivalsList: todaysArrivals.slice(0, 10),
      departuresList: todaysDepartures.slice(0, 10),
      recentBookings: allBookings.slice(0, 8),
      integrations: {
        paymentProvider: getPaymentProvider().providerName,
        channelManager: channelManagerAdapter.getStatus(),
      },
    });
  } catch (err) {
    console.error('Admin overview error:', err);
    res.status(500).json({ error: 'Failed to load dashboard overview' });
  }
});

function gtSqlDate(today: string) {
  return sql`${bookings.checkOutDate} > ${today}`;
}

// 3. Room Types & Physical Rooms CRUD
adminRouter.get('/rooms', requirePermission('rooms:read'), async (_req, res) => {
  try {
    const types = await db.select().from(roomTypes).orderBy(asc(roomTypes.displayOrder));
    const units = await db.select().from(rooms).orderBy(asc(rooms.roomNumber));
    res.json({ roomTypes: types, rooms: units });
  } catch (err) {
    console.error('Admin rooms error:', err);
    res.status(500).json({ error: 'Failed to load rooms' });
  }
});

const roomTypeSchema = z.object({
  slug: z.string().min(2).max(100),
  nameEn: z.string().min(2).max(140),
  nameAr: z.string().min(2).max(140),
  shortDescEn: z.string().min(4).max(400),
  shortDescAr: z.string().min(4).max(400),
  descriptionEn: z.string().min(4).max(2000),
  descriptionAr: z.string().min(4).max(2000),
  areaSqm: z.number().int().min(5).max(300),
  maxGuests: z.number().int().min(1).max(12),
  maxAdults: z.number().int().min(1).max(12),
  maxChildren: z.number().int().min(0).max(10).default(0),
  bedConfigEn: z.string().min(2).max(140),
  bedConfigAr: z.string().min(2).max(140),
  viewType: z.string().max(60).nullable().optional(),
  baseRate: z.number().nonnegative().nullable().optional(),
  weekendRate: z.number().nonnegative().nullable().optional(),
  isFeatured: z.boolean().default(false),
  isActive: z.boolean().default(true),
  displayOrder: z.number().int().default(0),
});

adminRouter.post('/room-types', requirePermission('rooms:write'), async (req: AuthRequest, res) => {
  try {
    const parsed = roomTypeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid room type data', details: parsed.error.flatten() });
      return;
    }
    const [hotel] = await db.select().from(hotels).limit(1);
    const d = parsed.data;
    const [created] = await db
      .insert(roomTypes)
      .values({
        hotelId: hotel.id,
        slug: d.slug,
        nameEn: d.nameEn,
        nameAr: d.nameAr,
        shortDescEn: d.shortDescEn,
        shortDescAr: d.shortDescAr,
        descriptionEn: d.descriptionEn,
        descriptionAr: d.descriptionAr,
        areaSqm: d.areaSqm,
        maxGuests: d.maxGuests,
        maxAdults: d.maxAdults,
        maxChildren: d.maxChildren,
        bedConfigEn: d.bedConfigEn,
        bedConfigAr: d.bedConfigAr,
        viewType: d.viewType ?? null,
        baseRate: d.baseRate !== undefined && d.baseRate !== null ? String(d.baseRate) : null,
        weekendRate: d.weekendRate !== undefined && d.weekendRate !== null ? String(d.weekendRate) : null,
        currency: hotel.defaultCurrency,
        isFeatured: d.isFeatured,
        isActive: d.isActive,
        displayOrder: d.displayOrder,
      })
      .returning();

    await logAudit(req, 'room_type_created', 'room_type', created.id, { slug: created.slug });
    res.status(201).json({ roomType: created });
  } catch (err) {
    console.error('Create room type error:', err);
    res.status(500).json({ error: 'Failed to create room type' });
  }
});

adminRouter.patch('/room-types/:id', requirePermission('rooms:write'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const parsed = roomTypeSchema.partial().safeParse(req.body);
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Invalid room type update' });
      return;
    }
    const d = parsed.data;
    const updatePayload: Record<string, unknown> = { updatedAt: new Date() };
    if (d.slug !== undefined) updatePayload.slug = d.slug;
    if (d.nameEn !== undefined) updatePayload.nameEn = d.nameEn;
    if (d.nameAr !== undefined) updatePayload.nameAr = d.nameAr;
    if (d.shortDescEn !== undefined) updatePayload.shortDescEn = d.shortDescEn;
    if (d.shortDescAr !== undefined) updatePayload.shortDescAr = d.shortDescAr;
    if (d.descriptionEn !== undefined) updatePayload.descriptionEn = d.descriptionEn;
    if (d.descriptionAr !== undefined) updatePayload.descriptionAr = d.descriptionAr;
    if (d.areaSqm !== undefined) updatePayload.areaSqm = d.areaSqm;
    if (d.maxGuests !== undefined) updatePayload.maxGuests = d.maxGuests;
    if (d.maxAdults !== undefined) updatePayload.maxAdults = d.maxAdults;
    if (d.maxChildren !== undefined) updatePayload.maxChildren = d.maxChildren;
    if (d.bedConfigEn !== undefined) updatePayload.bedConfigEn = d.bedConfigEn;
    if (d.bedConfigAr !== undefined) updatePayload.bedConfigAr = d.bedConfigAr;
    if (d.viewType !== undefined) updatePayload.viewType = d.viewType;
    if (d.baseRate !== undefined) updatePayload.baseRate = d.baseRate !== null ? String(d.baseRate) : null;
    if (d.weekendRate !== undefined) updatePayload.weekendRate = d.weekendRate !== null ? String(d.weekendRate) : null;
    if (d.isFeatured !== undefined) updatePayload.isFeatured = d.isFeatured;
    if (d.isActive !== undefined) updatePayload.isActive = d.isActive;
    if (d.displayOrder !== undefined) updatePayload.displayOrder = d.displayOrder;

    const [updated] = await db
      .update(roomTypes)
      .set(updatePayload)
      .where(eq(roomTypes.id, id))
      .returning();

    await logAudit(req, 'room_type_updated', 'room_type', id, updatePayload);
    res.json({ roomType: updated });
  } catch (err) {
    console.error('Update room type error:', err);
    res.status(500).json({ error: 'Failed to update room type' });
  }
});

adminRouter.post('/rooms', requirePermission('rooms:write'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      roomTypeId: z.number().int().positive(),
      roomNumber: z.string().min(1).max(20),
      floor: z.string().min(1).max(40).default('4th Floor'),
      status: z.enum(['available', 'occupied', 'out_of_service', 'archived']).default('available'),
      housekeepingStatus: z.enum(['clean', 'dirty', 'inspecting', 'maintenance']).default('clean'),
      notes: z.string().max(400).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid room unit data' });
      return;
    }
    const [hotel] = await db.select().from(hotels).limit(1);
    const [created] = await db
      .insert(rooms)
      .values({ ...parsed.data, hotelId: hotel.id })
      .returning();
    await logAudit(req, 'room_unit_created', 'room', created.id, { roomNumber: created.roomNumber });
    res.status(201).json({ room: created });
  } catch (err) {
    console.error('Create room unit error:', err);
    res.status(500).json({ error: 'Failed to create physical room unit' });
  }
});

adminRouter.patch('/rooms/:id', requirePermission('rooms:write'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const schema = z.object({
      roomTypeId: z.number().int().positive().optional(),
      roomNumber: z.string().min(1).max(20).optional(),
      floor: z.string().max(40).optional(),
      status: z.enum(['available', 'occupied', 'out_of_service', 'archived']).optional(),
      housekeepingStatus: z.enum(['clean', 'dirty', 'inspecting', 'maintenance']).optional(),
      notes: z.string().max(400).nullable().optional(),
      acknowledgeActiveBookings: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Invalid room unit update' });
      return;
    }

    // Taking a unit out of inventory while an active booking still holds it would make the
    // booking and the room status contradict each other, so it needs an explicit override.
    const takesUnitOutOfInventory =
      (parsed.data.status !== undefined && BLOCKED_ROOM_STATUSES.includes(parsed.data.status)) ||
      (parsed.data.housekeepingStatus !== undefined &&
        BLOCKED_HOUSEKEEPING_STATUSES.includes(parsed.data.housekeepingStatus));
    if (takesUnitOutOfInventory && !parsed.data.acknowledgeActiveBookings) {
      const holdingBookings = await db
        .select({ bookingReference: bookings.bookingReference, status: bookings.status })
        .from(bookingRooms)
        .innerJoin(bookings, eq(bookingRooms.bookingId, bookings.id))
        .where(
          and(
            eq(bookingRooms.assignedRoomId, id),
            inArray(bookings.status, ACTIVE_BOOKING_STATUSES),
            gte(bookings.checkOutDate, new Date().toISOString().slice(0, 10)),
          ),
        );
      if (holdingBookings.length > 0) {
        res.status(409).json({
          error: 'ROOM_HELD_BY_ACTIVE_BOOKINGS',
          bookings: holdingBookings,
          hint: 'Reassign those bookings first, or resend with acknowledgeActiveBookings: true.',
        });
        return;
      }
    }

    const { acknowledgeActiveBookings: _acknowledge, ...roomUpdates } = parsed.data;
    const [updated] = await db
      .update(rooms)
      .set({ ...roomUpdates, updatedAt: new Date() })
      .where(eq(rooms.id, id))
      .returning();
    await logAudit(req, 'room_unit_updated', 'room', id, roomUpdates);
    res.json({ room: updated });
  } catch (err) {
    console.error('Update room unit error:', err);
    res.status(500).json({ error: 'Failed to update room unit' });
  }
});

// 4. Bookings Management & Export
adminRouter.get('/bookings', requirePermission('bookings:read'), async (req, res) => {
  try {
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : '';
    const rows = await db
      .select({
        booking: bookings,
        guest: guests,
      })
      .from(bookings)
      .innerJoin(guests, eq(bookings.guestId, guests.id))
      .orderBy(desc(bookings.createdAt));

    const roomAllocations = await db
      .select({
        id: bookingRooms.id,
        bookingId: bookingRooms.bookingId,
        roomTypeId: bookingRooms.roomTypeId,
        assignedRoomId: bookingRooms.assignedRoomId,
        roomTypeNameEn: roomTypes.nameEn,
        roomTypeNameAr: roomTypes.nameAr,
        roomNumber: rooms.roomNumber,
      })
      .from(bookingRooms)
      .innerJoin(roomTypes, eq(bookingRooms.roomTypeId, roomTypes.id))
      .leftJoin(rooms, eq(bookingRooms.assignedRoomId, rooms.id));

    const historyRows = await db
      .select()
      .from(bookingStatusHistory)
      .orderBy(desc(bookingStatusHistory.createdAt));

    const filtered = statusFilter && statusFilter !== 'all'
      ? rows.filter((r) => r.booking.status === statusFilter)
      : rows;

    if (req.query.format === 'csv') {
      const headers = [
        'Reference',
        'Status',
        'Payment Status',
        'Guest Name',
        'Guest Email',
        'Check-in',
        'Check-out',
        'Nights',
        'Rooms',
        'Total',
        'Currency',
      ];
      const lines = [
        headers.map(sanitizeCsvCell).join(','),
        ...filtered.map((r) =>
          [
            r.booking.bookingReference,
            r.booking.status,
            r.booking.paymentStatus,
            r.guest.fullName,
            r.guest.email,
            r.booking.checkInDate,
            r.booking.checkOutDate,
            r.booking.nights,
            r.booking.roomsCount,
            r.booking.totalAmount ?? 'Pending',
            r.booking.currency,
          ]
            .map(sanitizeCsvCell)
            .join(','),
        ),
      ];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="new-midtown-bookings.csv"');
      res.send(lines.join('\n'));
      return;
    }

    const enriched = filtered.map((r) => ({
      ...r.booking,
      guest: r.guest,
      allocatedRooms: roomAllocations.filter((a) => a.bookingId === r.booking.id),
      history: historyRows.filter((h) => h.bookingId === r.booking.id),
    }));

    res.json({ bookings: enriched });
  } catch (err) {
    console.error('Admin bookings list error:', err);
    res.status(500).json({ error: 'Failed to load bookings' });
  }
});

adminRouter.patch('/bookings/:id', requirePermission('bookings:manage'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const schema = z.object({
      status: z
        .enum([
          'pending_confirmation',
          'confirmed',
          'checked_in',
          'checked_out',
          'cancelled',
          'no_show',
          'expired',
        ])
        .optional(),
      paymentStatus: z
        .enum(['unconfigured_pending', 'awaiting_payment', 'partially_paid', 'paid', 'refunded'])
        .optional(),
      internalNotes: z.string().max(1000).nullable().optional(),
      assignedRoomId: z.number().int().positive().nullable().optional(),
      bookingRoomId: z.number().int().positive().optional(),
      reason: z.string().max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Invalid booking update payload' });
      return;
    }

    const [existing] = await db.select().from(bookings).where(eq(bookings.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Booking not found' });
      return;
    }

    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (parsed.data.status !== undefined) updates.status = parsed.data.status;
    if (parsed.data.paymentStatus !== undefined) updates.paymentStatus = parsed.data.paymentStatus;
    if (parsed.data.internalNotes !== undefined) updates.internalNotes = parsed.data.internalNotes;

    const [updated] = await db.update(bookings).set(updates).where(eq(bookings.id, id)).returning();

    if (parsed.data.status && parsed.data.status !== existing.status) {
      await db.insert(bookingStatusHistory).values({
        bookingId: id,
        fromStatus: existing.status,
        toStatus: parsed.data.status,
        changedByUserId: req.staffUser?.id ?? null,
        reason: parsed.data.reason || 'Updated via Admin Dashboard',
      });
    }

    if (parsed.data.bookingRoomId && parsed.data.assignedRoomId !== undefined) {
      const assignment = await assignPhysicalRoomToBooking({
        bookingId: id,
        bookingRoomId: parsed.data.bookingRoomId,
        assignedRoomId: parsed.data.assignedRoomId,
      });
      if (!assignment.ok) {
        res.status(409).json({ error: assignment.error });
        return;
      }
    }

    await logAudit(req, 'booking_updated', 'booking', id, parsed.data);
    res.json({ booking: updated });
  } catch (err) {
    console.error('Update booking error:', err);
    res.status(500).json({ error: 'Failed to update booking' });
  }
});

adminRouter.post('/bookings/:id/refund', requirePermission('bookings:manage'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const schema = z.object({
      amount: z.number().positive(),
      reason: z.string().min(2).max(400),
    });
    const parsed = schema.safeParse(req.body);
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Invalid refund payload' });
      return;
    }

    const [booking] = await db.select().from(bookings).where(eq(bookings.id, id)).limit(1);
    if (!booking) {
      res.status(404).json({ error: 'Booking not found' });
      return;
    }

    let [payment] = await db.select().from(payments).where(eq(payments.bookingId, id)).limit(1);
    if (!payment) {
      [payment] = await db
        .insert(payments)
        .values({
          bookingId: id,
          provider: 'manual',
          amount: String(parsed.data.amount),
          currency: booking.currency,
          status: 'refunded',
        })
        .returning();
    }

    const [refund] = await db
      .insert(refunds)
      .values({
        paymentId: payment.id,
        bookingId: id,
        amount: String(parsed.data.amount),
        reason: parsed.data.reason,
        processedByUserId: req.staffUser?.id ?? null,
      })
      .returning();

    await db.update(bookings).set({ paymentStatus: 'refunded', updatedAt: new Date() }).where(eq(bookings.id, id));
    await logAudit(req, 'refund_recorded', 'booking', id, { amount: parsed.data.amount });
    res.status(201).json({ refund });
  } catch (err) {
    console.error('Refund error:', err);
    res.status(500).json({ error: 'Failed to record refund' });
  }
});

// 5. Rates, Pricing Rules & Promotions
adminRouter.get('/rates', requirePermission('rates:read'), async (req, res) => {
  try {
    const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
    const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;

    const ratesList =
      startDate && endDate
        ? await db
            .select()
            .from(roomRates)
            .where(and(gte(roomRates.rateDate, startDate), lte(roomRates.rateDate, endDate)))
            .orderBy(asc(roomRates.rateDate))
        : await db.select().from(roomRates).orderBy(asc(roomRates.rateDate)).limit(200);

    const rules = await db.select().from(pricingRules).orderBy(desc(pricingRules.createdAt));
    const promos = await db.select().from(promotions);
    res.json({ roomRates: ratesList, pricingRules: rules, promotions: promos });
  } catch (err) {
    console.error('Load rates error:', err);
    res.status(500).json({ error: 'Failed to load rates' });
  }
});

adminRouter.post('/rates/bulk', requirePermission('rates:write'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      roomTypeId: z.number().int().positive(),
      startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      nightlyRate: z.number().nonnegative().nullable().optional(),
      inventoryOverride: z.number().int().nonnegative().nullable().optional(),
      minStayNights: z.number().int().min(1).max(30).nullable().optional(),
      closedToArrival: z.boolean().default(false),
      isClosed: z.boolean().default(false),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid rate update payload' });
      return;
    }

    const start = new Date(`${parsed.data.startDate}T00:00:00Z`);
    const end = new Date(`${parsed.data.endDate}T00:00:00Z`);
    if (end < start) {
      res.status(400).json({ error: 'End date must be on or after start date.' });
      return;
    }

    const dates: string[] = [];
    for (let d = new Date(start); d <= end && dates.length < 90; d.setUTCDate(d.getUTCDate() + 1)) {
      dates.push(d.toISOString().slice(0, 10));
    }

    for (const rateDate of dates) {
      await db
        .insert(roomRates)
        .values({
          roomTypeId: parsed.data.roomTypeId,
          rateDate,
          nightlyRate:
            parsed.data.nightlyRate !== undefined && parsed.data.nightlyRate !== null
              ? String(parsed.data.nightlyRate)
              : null,
          inventoryOverride: parsed.data.inventoryOverride ?? null,
          minStayNights: parsed.data.minStayNights ?? null,
          closedToArrival: parsed.data.closedToArrival,
          isClosed: parsed.data.isClosed,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [roomRates.roomTypeId, roomRates.rateDate],
          set: {
            nightlyRate:
              parsed.data.nightlyRate !== undefined && parsed.data.nightlyRate !== null
                ? String(parsed.data.nightlyRate)
                : null,
            inventoryOverride: parsed.data.inventoryOverride ?? null,
            minStayNights: parsed.data.minStayNights ?? null,
            closedToArrival: parsed.data.closedToArrival,
            isClosed: parsed.data.isClosed,
            updatedAt: new Date(),
          },
        });
    }

    await logAudit(req, 'bulk_rates_updated', 'room_rates', parsed.data.roomTypeId, {
      datesCount: dates.length,
      startDate: parsed.data.startDate,
      endDate: parsed.data.endDate,
    });
    res.json({ updatedDates: dates.length });
  } catch (err) {
    console.error('Bulk rate update error:', err);
    res.status(500).json({ error: 'Failed to update daily rates' });
  }
});

adminRouter.post('/pricing-rules', requirePermission('rates:write'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      nameEn: z.string().min(2).max(120),
      nameAr: z.string().min(2).max(120),
      ruleType: z.enum(['seasonal', 'weekend', 'length_of_stay']),
      startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      adjustmentType: z.enum(['percent', 'fixed']),
      adjustmentValue: z.number().finite().min(-100).max(1000),
      minNights: z.number().int().min(1).nullable().optional(),
      isActive: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid pricing rule' });
      return;
    }
    const [hotel] = await db.select().from(hotels).limit(1);
    const [created] = await db
      .insert(pricingRules)
      .values({
        hotelId: hotel.id,
        nameEn: parsed.data.nameEn,
        nameAr: parsed.data.nameAr,
        ruleType: parsed.data.ruleType,
        startDate: parsed.data.startDate ?? null,
        endDate: parsed.data.endDate ?? null,
        adjustmentType: parsed.data.adjustmentType,
        adjustmentValue: String(parsed.data.adjustmentValue),
        minNights: parsed.data.minNights ?? null,
        isActive: parsed.data.isActive,
      })
      .returning();
    await logAudit(req, 'pricing_rule_created', 'pricing_rule', created.id);
    res.status(201).json({ pricingRule: created });
  } catch (err) {
    console.error('Create pricing rule error:', err);
    res.status(500).json({ error: 'Failed to create pricing rule' });
  }
});

adminRouter.post('/promotions', requirePermission('rates:write'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      code: z.string().min(2).max(30),
      nameEn: z.string().min(2).max(120),
      nameAr: z.string().min(2).max(120),
      discountType: z.enum(['percent', 'fixed']),
      discountValue: z.number().positive().max(1000000),
      validFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      validTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      maxUses: z.number().int().positive().nullable().optional(),
      isActive: z.boolean().default(true),
    })
      .refine((value) => value.discountType !== 'percent' || value.discountValue <= 100, {
        message: 'Percentage discounts cannot exceed 100%.',
      })
      .refine((value) => !value.validFrom || !value.validTo || value.validFrom <= value.validTo, {
        message: 'Promotion end date must be on or after its start date.',
      });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid promotion data' });
      return;
    }
    const [hotel] = await db.select().from(hotels).limit(1);
    const [created] = await db
      .insert(promotions)
      .values({
        hotelId: hotel.id,
        code: parsed.data.code.trim().toUpperCase(),
        nameEn: parsed.data.nameEn,
        nameAr: parsed.data.nameAr,
        discountType: parsed.data.discountType,
        discountValue: String(parsed.data.discountValue),
        validFrom: parsed.data.validFrom ?? null,
        validTo: parsed.data.validTo ?? null,
        maxUses: parsed.data.maxUses ?? null,
        isActive: parsed.data.isActive,
      })
      .returning();
    await logAudit(req, 'promotion_created', 'promotion', created.id, { code: created.code });
    res.status(201).json({ promotion: created });
  } catch (err) {
    console.error('Create promotion error:', err);
    res.status(500).json({ error: 'Failed to create promotion' });
  }
});

// 6. Guests Directory
adminRouter.get('/guests', requirePermission('guests:read'), async (_req, res) => {
  try {
    const guestList = await db.select().from(guests).orderBy(desc(guests.createdAt));
    const bookingCounts = await db
      .select({
        guestId: bookings.guestId,
        count: sql<number>`count(*)::int`,
      })
      .from(bookings)
      .groupBy(bookings.guestId);
    const countMap = new Map(bookingCounts.map((c) => [c.guestId, c.count]));
    res.json({
      guests: guestList.map((g) => ({ ...g, bookingCount: countMap.get(g.id) ?? 0 })),
    });
  } catch (err) {
    console.error('Load guests error:', err);
    res.status(500).json({ error: 'Failed to load guests' });
  }
});

adminRouter.patch('/guests/:id', requirePermission('guests:write'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const schema = z.object({
      internalNotes: z.string().max(1000).nullable().optional(),
      marketingOptIn: z.boolean().optional(),
      nationality: z.string().max(80).nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Invalid guest update' });
      return;
    }
    const [updated] = await db
      .update(guests)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(guests.id, id))
      .returning();
    await logAudit(req, 'guest_updated', 'guest', id);
    res.json({ guest: updated });
  } catch (err) {
    console.error('Update guest error:', err);
    res.status(500).json({ error: 'Failed to update guest' });
  }
});

// 7. CMS Content, FAQs, Facilities, Reviews, Contact Messages
adminRouter.get('/content', requirePermission('content:read'), async (_req, res) => {
  try {
    const pages = await db.select().from(contentPages).orderBy(asc(contentPages.slug));
    const faqList = await db.select().from(faqs).orderBy(asc(faqs.sortOrder));
    const facilityList = await db.select().from(facilities).orderBy(asc(facilities.displayOrder));
    const reviewList = await db.select().from(reviews).orderBy(desc(reviews.createdAt));
    const messages = await db.select().from(contactMessages).orderBy(desc(contactMessages.createdAt));
    res.json({ pages, faqs: faqList, facilities: facilityList, reviews: reviewList, contactMessages: messages });
  } catch (err) {
    console.error('Admin content error:', err);
    res.status(500).json({ error: 'Failed to load CMS content' });
  }
});

adminRouter.put('/content/:id', requirePermission('content:write'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const schema = z.object({
      titleEn: z.string().min(2).max(200),
      titleAr: z.string().min(2).max(200),
      subtitleEn: z.string().max(300).nullable().optional(),
      subtitleAr: z.string().max(300).nullable().optional(),
      bodyEn: z.string().min(2).max(8000),
      bodyAr: z.string().min(2).max(8000),
      status: z.enum(['draft', 'published']),
      seoTitleEn: z.string().max(160).nullable().optional(),
      seoTitleAr: z.string().max(160).nullable().optional(),
      seoDescEn: z.string().max(320).nullable().optional(),
      seoDescAr: z.string().max(320).nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Invalid content page payload' });
      return;
    }

    const [updated] = await db
      .update(contentPages)
      .set({
        ...parsed.data,
        revision: sql`${contentPages.revision} + 1`,
        updatedByUserId: req.staffUser?.id ?? null,
        updatedAt: new Date(),
      })
      .where(eq(contentPages.id, id))
      .returning();

    await logAudit(req, 'content_page_updated', 'content_page', id, { status: parsed.data.status });
    res.json({ page: updated });
  } catch (err) {
    console.error('Update content page error:', err);
    res.status(500).json({ error: 'Failed to update content page' });
  }
});

adminRouter.post('/faqs', requirePermission('content:write'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      categoryEn: z.string().min(2).max(80),
      categoryAr: z.string().min(2).max(80),
      questionEn: z.string().min(4).max(400),
      questionAr: z.string().min(4).max(400),
      answerEn: z.string().min(4).max(2000),
      answerAr: z.string().min(4).max(2000),
      isPublished: z.boolean().default(true),
      sortOrder: z.number().int().default(0),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid FAQ payload' });
      return;
    }
    const [hotel] = await db.select().from(hotels).limit(1);
    const [created] = await db
      .insert(faqs)
      .values({ ...parsed.data, hotelId: hotel.id })
      .returning();
    await logAudit(req, 'faq_created', 'faq', created.id);
    res.status(201).json({ faq: created });
  } catch (err) {
    console.error('Create FAQ error:', err);
    res.status(500).json({ error: 'Failed to create FAQ' });
  }
});

adminRouter.patch('/reviews/:id', requirePermission('content:write'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const schema = z.object({ isApproved: z.boolean() });
    const parsed = schema.safeParse(req.body);
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Invalid review update' });
      return;
    }
    const [updated] = await db
      .update(reviews)
      .set({ isApproved: parsed.data.isApproved })
      .where(eq(reviews.id, id))
      .returning();
    await logAudit(req, 'review_moderated', 'review', id, parsed.data);
    res.json({ review: updated });
  } catch (err) {
    console.error('Moderate review error:', err);
    res.status(500).json({ error: 'Failed to moderate review' });
  }
});

adminRouter.patch('/contact-messages/:id', requirePermission('content:write'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const schema = z.object({
      status: z.enum(['new', 'in_progress', 'resolved']),
      internalNotes: z.string().max(1000).nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Invalid contact message update' });
      return;
    }
    const [updated] = await db
      .update(contactMessages)
      .set(parsed.data)
      .where(eq(contactMessages.id, id))
      .returning();
    res.json({ message: updated });
  } catch (err) {
    console.error('Update contact message error:', err);
    res.status(500).json({ error: 'Failed to update message' });
  }
});

// 8. Media Library & Authorized Photo Upload
adminRouter.get('/media', requirePermission('rooms:read'), async (_req, res) => {
  try {
    const assets = await db
      .select()
      .from(mediaAssets)
      .where(eq(mediaAssets.isArchived, false))
      .orderBy(asc(mediaAssets.sortOrder), desc(mediaAssets.createdAt));

    const assignments = await db.select().from(roomImages);
    res.json({ assets, roomAssignments: assignments });
  } catch (err) {
    console.error('Load media library error:', err);
    res.status(500).json({ error: 'Failed to load media library' });
  }
});

adminRouter.post(
  '/media',
  requirePermission('media:write'),
  upload.single('file'),
  async (req: AuthRequest, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'No valid image file uploaded.' });
        return;
      }

      // The declared Content-Type is only a hint; the decision comes from the bytes.
      const sniffed = sniffImageType(req.file.buffer);
      if (!sniffed || !declaredTypeMatchesContent(req.file.mimetype, sniffed)) {
        res.status(400).json({
          error: 'File content is not a valid JPEG, PNG or WebP image.',
          declaredType: req.file.mimetype,
          detectedType: sniffed,
        });
        return;
      }

      const fileName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${IMAGE_EXTENSIONS[sniffed]}`;
      const storageKey = `site/${fileName}`;
      const stored = await putStoredObject(storageKey, req.file.buffer, sniffed);
      if (!stored) {
        if (process.env['NODE_ENV'] === 'production') {
          // Refuse instead of writing to a filesystem that does not survive the deploy.
          res.status(503).json({ error: 'Image storage is not configured.' });
          return;
        }
        // Local development only.
        writeUploadToLocalDisk(fileName, req.file.buffer);
      }

      const [hotel] = await db.select().from(hotels).limit(1);
      const bodySchema = z.object({
        category: z.enum(['hero', 'room', 'facility', 'gallery', 'cairo', 'general']).default('gallery'),
        altEn: z.string().min(2).max(200),
        altAr: z.string().min(2).max(200),
        captionEn: z.string().max(300).optional(),
        captionAr: z.string().max(300).optional(),
        roomTypeId: z.coerce.number().int().positive().optional(),
        isPrimary: z.coerce.boolean().optional(),
        isGalleryVisible: z.coerce.boolean().default(true),
      });
      const parsed = bodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid media metadata', details: parsed.error.flatten() });
        return;
      }

      const storagePath = `/uploads/${fileName}`;
      const [asset] = await db
        .insert(mediaAssets)
        .values({
          hotelId: hotel.id,
          fileName: req.file.originalname,
          storagePath,
          mimeType: sniffed,
          sizeBytes: req.file.size,
          category: parsed.data.category,
          altEn: parsed.data.altEn,
          altAr: parsed.data.altAr,
          captionEn: parsed.data.captionEn || null,
          captionAr: parsed.data.captionAr || null,
          licenseStatus: 'owner_authorized',
          isGalleryVisible: parsed.data.isGalleryVisible,
          uploadedByUserId: req.staffUser?.id ?? null,
        })
        .returning();

      if (parsed.data.roomTypeId) {
        await db
          .insert(roomImages)
          .values({
            roomTypeId: parsed.data.roomTypeId,
            mediaAssetId: asset.id,
            isPrimary: Boolean(parsed.data.isPrimary),
          })
          .onConflictDoNothing();
      }

      await logAudit(req, 'media_uploaded', 'media_asset', asset.id, { storagePath });
      res.status(201).json({ asset });
    } catch (err) {
      console.error('Upload media error:', err);
      res.status(500).json({ error: 'Failed to upload media asset' });
    }
  },
);

adminRouter.post('/media/:id/assign-room', requirePermission('media:write'), async (req: AuthRequest, res) => {
  try {
    const assetId = Number(req.params.id);
    const schema = z.object({
      roomTypeId: z.number().int().positive(),
      isPrimary: z.boolean().default(false),
    });
    const parsed = schema.safeParse(req.body);
    if (!Number.isInteger(assetId) || !parsed.success) {
      res.status(400).json({ error: 'Invalid room image assignment' });
      return;
    }

    if (parsed.data.isPrimary) {
      await db
        .update(roomImages)
        .set({ isPrimary: false })
        .where(eq(roomImages.roomTypeId, parsed.data.roomTypeId));
    }

    const [link] = await db
      .insert(roomImages)
      .values({
        roomTypeId: parsed.data.roomTypeId,
        mediaAssetId: assetId,
        isPrimary: parsed.data.isPrimary,
      })
      .onConflictDoUpdate({
        target: [roomImages.roomTypeId, roomImages.mediaAssetId],
        set: { isPrimary: parsed.data.isPrimary },
      })
      .returning();

    res.json({ assignment: link });
  } catch (err) {
    console.error('Assign media error:', err);
    res.status(500).json({ error: 'Failed to assign image to room type' });
  }
});

adminRouter.delete('/media/:id', requirePermission('media:write'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid media ID' });
      return;
    }
    const [archived] = await db
      .update(mediaAssets)
      .set({ isArchived: true })
      .where(eq(mediaAssets.id, id))
      .returning();
    await logAudit(req, 'media_archived', 'media_asset', id);
    res.json({ asset: archived });
  } catch (err) {
    console.error('Archive media error:', err);
    res.status(500).json({ error: 'Failed to archive media asset' });
  }
});

// 9. Staff, Roles, Permissions & Audit Logs
adminRouter.get('/staff', requirePermission('staff:manage'), async (_req, res) => {
  try {
    const staffList = await db
      .select({
        id: users.id,
        uid: users.uid,
        email: users.email,
        fullName: users.fullName,
        isActive: users.isActive,
        roleId: users.roleId,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(asc(users.id));

    const roleList = await db.select().from(roles).orderBy(asc(roles.id));
    const permList = await db.select().from(permissions).orderBy(asc(permissions.id));
    const rolePermRows = await db.select().from(rolePermissions);
    const logs = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(50);

    res.json({
      staff: staffList,
      roles: roleList,
      permissions: permList,
      rolePermissions: rolePermRows,
      auditLogs: logs,
    });
  } catch (err) {
    console.error('Staff load error:', err);
    res.status(500).json({ error: 'Failed to load staff and roles' });
  }
});

adminRouter.patch('/staff/:id', requirePermission('staff:manage'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const schema = z.object({
      roleId: z.number().int().positive().optional(),
      isActive: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Invalid staff update' });
      return;
    }
    const [updated] = await db
      .update(users)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning();
    await logAudit(req, 'staff_updated', 'user', id, parsed.data);
    res.json({ staffMember: updated });
  } catch (err) {
    console.error('Update staff error:', err);
    res.status(500).json({ error: 'Failed to update staff member' });
  }
});

// 10. Hotel Settings & Source-of-Truth Management
adminRouter.get('/settings', requirePermission('dashboard:read'), async (_req, res) => {
  try {
    const [hotel] = await db.select().from(hotels).limit(1);
    const sot = await db
      .select()
      .from(sourceOfTruthRecords)
      .where(eq(sourceOfTruthRecords.hotelId, hotel.id))
      .orderBy(asc(sourceOfTruthRecords.id));
    res.json({ hotel, sourceOfTruth: sot });
  } catch (err) {
    console.error('Load settings error:', err);
    res.status(500).json({ error: 'Failed to load hotel settings' });
  }
});

adminRouter.patch('/settings', requirePermission('settings:write'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      nameEn: z.string().min(2).max(160).optional(),
      nameAr: z.string().min(2).max(160).optional(),
      addressEn: z.string().min(4).max(300).optional(),
      addressAr: z.string().min(4).max(300).optional(),
      phonePrimary: z.string().min(4).max(40).optional(),
      phoneSecondary: z.string().max(40).nullable().optional(),
      publicEmail: z.string().email().nullable().optional(),
      checkInTime: z.string().min(3).max(20).optional(),
      checkOutTime: z.string().min(3).max(20).optional(),
      defaultCurrency: z.enum(['USD', 'EGP', 'EUR', 'GBP']).optional(),
      taxRatePercent: z.number().min(0).max(50).nullable().optional(),
      cityTaxPerNight: z.number().min(0).max(500).nullable().optional(),
      cancellationPolicyEn: z.string().max(2000).nullable().optional(),
      cancellationPolicyAr: z.string().max(2000).nullable().optional(),
      minStayNights: z.number().int().min(1).max(30).optional(),
      maxStayNights: z.number().int().min(1).max(180).optional(),
      directBookingPaymentMode: z.enum(['pending_confirmation', 'manual_on_arrival', 'gateway']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid settings update', details: parsed.error.flatten() });
      return;
    }

    const [hotel] = await db.select().from(hotels).limit(1);
    const d = parsed.data;
    const payload: Record<string, unknown> = { updatedAt: new Date() };
    for (const [k, v] of Object.entries(d)) {
      if (v !== undefined) {
        if (k === 'taxRatePercent' || k === 'cityTaxPerNight') {
          payload[k] = v !== null ? String(v) : null;
        } else {
          payload[k] = v;
        }
      }
    }

    const [updated] = await db
      .update(hotels)
      .set(payload)
      .where(eq(hotels.id, hotel.id))
      .returning();

    await logAudit(req, 'hotel_settings_updated', 'hotel', hotel.id, payload);
    res.json({ hotel: updated });
  } catch (err) {
    console.error('Update settings error:', err);
    res.status(500).json({ error: 'Failed to update hotel settings' });
  }
});

// 11. Operational & Financial Reports + CSV
adminRouter.get('/reports', requirePermission('reports:read'), async (req, res) => {
  try {
    const startDate = typeof req.query.startDate === 'string' && req.query.startDate ? req.query.startDate : '2020-01-01';
    const endDate = typeof req.query.endDate === 'string' && req.query.endDate ? req.query.endDate : '2099-12-31';

    const [hotel] = await db.select().from(hotels).limit(1);
    const rangeBookings = await db
      .select()
      .from(bookings)
      .where(and(gte(bookings.checkInDate, startDate), lte(bookings.checkInDate, endDate)))
      .orderBy(asc(bookings.checkInDate));

    const allRoomTypes = await db.select().from(roomTypes).orderBy(asc(roomTypes.displayOrder));
    const rangeBookingIds = rangeBookings.map((b) => b.id);
    const allocRows =
      rangeBookingIds.length > 0
        ? await db.select().from(bookingRooms).where(inArray(bookingRooms.bookingId, rangeBookingIds))
        : [];
    const rangeBookingMap = new Map(rangeBookings.map((b) => [b.id, b]));

    const roomPerf = allRoomTypes.map((rt) => {
      const matched = allocRows.filter((a) => a.roomTypeId === rt.id);
      let bookingsCount = 0;
      let nightsSold = 0;
      let grossRevenue = 0;
      for (const a of matched) {
        const bk = rangeBookingMap.get(a.bookingId);
        if (!bk || bk.status === 'cancelled') continue;
        bookingsCount += 1;
        nightsSold += bk.nights;
        if (a.subtotalSnapshot !== null) {
          grossRevenue += Number(a.subtotalSnapshot);
        } else if (bk.totalAmount !== null) {
          grossRevenue += Number(bk.totalAmount) / Math.max(1, bk.roomsCount);
        }
      }
      return {
        roomTypeId: rt.id,
        nameEn: rt.nameEn,
        nameAr: rt.nameAr,
        bookingsCount,
        nightsSold,
        revenue: grossRevenue.toFixed(2),
      };
    });

    const totalBookings = rangeBookings.length;
    const cancelledCount = rangeBookings.filter((b) => b.status === 'cancelled').length;
    const activeCount = totalBookings - cancelledCount;
    const revenueBookings = rangeBookings.filter(
      (b) => b.status !== 'cancelled' && b.totalAmount !== null,
    );
    const revenue = revenueBookings.reduce((s, b) => s + Number(b.totalAmount || 0), 0);
    const totalSoldNights = revenueBookings.reduce((s, b) => s + b.nights * b.roomsCount, 0);
    const adr = totalSoldNights > 0 ? Number((revenue / totalSoldNights).toFixed(2)) : null;

    // Group by month & check-in date for Recharts report trend visualizations
    const monthMap = new Map<string, { period: string; bookings: number; cancelled: number; revenue: number; nights: number }>();
    const dayMap = new Map<string, { date: string; bookings: number; revenue: number; nights: number }>();

    for (const bk of rangeBookings) {
      const monthKey = bk.checkInDate.slice(0, 7);
      const mEntry = monthMap.get(monthKey) || { period: monthKey, bookings: 0, cancelled: 0, revenue: 0, nights: 0 };
      mEntry.bookings += 1;
      if (bk.status === 'cancelled') {
        mEntry.cancelled += 1;
      } else {
        mEntry.nights += bk.nights * bk.roomsCount;
        mEntry.revenue = Number((mEntry.revenue + Number(bk.totalAmount || 0)).toFixed(2));
      }
      monthMap.set(monthKey, mEntry);

      const dKey = bk.checkInDate;
      const dEntry = dayMap.get(dKey) || { date: dKey, bookings: 0, revenue: 0, nights: 0 };
      if (bk.status !== 'cancelled') {
        dEntry.bookings += 1;
        dEntry.nights += bk.nights * bk.roomsCount;
        dEntry.revenue = Number((dEntry.revenue + Number(bk.totalAmount || 0)).toFixed(2));
      }
      dayMap.set(dKey, dEntry);
    }

    if (req.query.format === 'csv') {
      const headers = ['Room Type', 'Bookings Count', 'Nights Sold', 'Gross Room Revenue'];
      const lines = [
        headers.map(sanitizeCsvCell).join(','),
        ...roomPerf.map((r) => [r.nameEn, r.bookingsCount, r.nightsSold, r.revenue].map(sanitizeCsvCell).join(',')),
      ];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="new-midtown-room-performance.csv"');
      res.send(lines.join('\n'));
      return;
    }

    res.json({
      currency: hotel.defaultCurrency,
      summary: {
        totalBookings,
        activeBookings: activeCount,
        cancelledBookings: cancelledCount,
        cancellationRate: totalBookings > 0 ? Number(((cancelledCount / totalBookings) * 100).toFixed(1)) : 0,
        totalRevenue: Number(revenue.toFixed(2)),
        totalSoldNights,
        adr,
      },
      roomPerformance: roomPerf,
      monthlyTrend: Array.from(monthMap.values()),
      dailyBreakdown: Array.from(dayMap.values()),
    });
  } catch (err) {
    console.error('Reports error:', err);
    res.status(500).json({ error: 'Failed to generate reports' });
  }
});
