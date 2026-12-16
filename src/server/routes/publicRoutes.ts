import { Router } from 'express';
import { and, asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db, pool } from '../../db/index.ts';
import {
  amenities,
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
  reviews,
  roomImages,
  roomTypeAmenities,
  roomTypes,
  sourceOfTruthRecords,
} from '../../db/schema.ts';
import { ensureDatabaseSeeded } from '../seed/seedData.ts';
import { calculateAvailabilityAndPricing } from '../modules/pricingEngine.ts';
import { createReservation } from '../modules/bookingService.ts';
import { issueCancellationToken, verifyCancellationToken } from '../modules/cancellationToken.ts';
import { channelManagerAdapter, getPaymentProvider } from '../modules/paymentAndChannelAdapters.ts';

export const publicRouter = Router();

// Readiness endpoint retained for existing monitors; /livez is process-only liveness.
publicRouter.get('/health', async (_req, res) => {
  try {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL statement_timeout = 2000');
      await client.query('SELECT 1');
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    res.status(200).json({ ok: true, service: 'new-midtown-api', version: 'v1', dependencies: { postgres: 'ready' } });
  } catch {
    res.status(503).json({ ok: false, service: 'new-midtown-api', dependencies: { postgres: 'unavailable' } });
  }
});

publicRouter.get('/hotel', async (_req, res) => {
  try {
    await ensureDatabaseSeeded();
    const [hotel] = await db.select().from(hotels).limit(1);
    const activeFacilities = await db
      .select()
      .from(facilities)
      .where(and(eq(facilities.hotelId, hotel.id), eq(facilities.isActive, true)))
      .orderBy(asc(facilities.displayOrder));
    const sot = await db
      .select()
      .from(sourceOfTruthRecords)
      .where(eq(sourceOfTruthRecords.hotelId, hotel.id));

    res.json({
      hotel,
      facilities: activeFacilities,
      sourceOfTruthSummary: sot,
      integrations: {
        paymentProvider: {
          name: getPaymentProvider().providerName,
          mode: hotel.directBookingPaymentMode,
        },
        channelManager: channelManagerAdapter.getStatus(),
      },
    });
  } catch (err) {
    console.error('Error fetching hotel info:', err);
    res.status(500).json({ error: 'Unable to load hotel information' });
  }
});

publicRouter.get('/rooms', async (_req, res) => {
  try {
    await ensureDatabaseSeeded();
    const [hotel] = await db.select().from(hotels).limit(1);
    const types = await db
      .select()
      .from(roomTypes)
      .where(and(eq(roomTypes.hotelId, hotel.id), eq(roomTypes.isActive, true)))
      .orderBy(asc(roomTypes.displayOrder));

    const amenityLinks = await db
      .select({
        roomTypeId: roomTypeAmenities.roomTypeId,
        id: amenities.id,
        slug: amenities.slug,
        nameEn: amenities.nameEn,
        nameAr: amenities.nameAr,
        iconName: amenities.iconName,
      })
      .from(roomTypeAmenities)
      .innerJoin(amenities, eq(roomTypeAmenities.amenityId, amenities.id));

    const imageLinks = await db
      .select({
        roomTypeId: roomImages.roomTypeId,
        isPrimary: roomImages.isPrimary,
        sortOrder: roomImages.sortOrder,
        assetId: mediaAssets.id,
        storagePath: mediaAssets.storagePath,
        altEn: mediaAssets.altEn,
        altAr: mediaAssets.altAr,
        captionEn: mediaAssets.captionEn,
        captionAr: mediaAssets.captionAr,
        licenseStatus: mediaAssets.licenseStatus,
      })
      .from(roomImages)
      .innerJoin(mediaAssets, eq(roomImages.mediaAssetId, mediaAssets.id))
      .where(eq(mediaAssets.isArchived, false))
      .orderBy(desc(roomImages.isPrimary), asc(roomImages.sortOrder));

    const enriched = types.map((rt) => ({
      ...rt,
      amenities: amenityLinks.filter((a) => a.roomTypeId === rt.id),
      images: imageLinks.filter((img) => img.roomTypeId === rt.id),
    }));

    res.json({ rooms: enriched });
  } catch (err) {
    console.error('Error fetching room catalog:', err);
    res.status(500).json({ error: 'Unable to load room catalog' });
  }
});

publicRouter.get('/rooms/:slug', async (req, res) => {
  try {
    await ensureDatabaseSeeded();
    const slug = String(req.params.slug || '').trim();
    const [rt] = await db
      .select()
      .from(roomTypes)
      .where(and(eq(roomTypes.slug, slug), eq(roomTypes.isActive, true)))
      .limit(1);

    if (!rt) {
      res.status(404).json({ error: 'Room type not found' });
      return;
    }

    const amenityLinks = await db
      .select({
        id: amenities.id,
        slug: amenities.slug,
        nameEn: amenities.nameEn,
        nameAr: amenities.nameAr,
        iconName: amenities.iconName,
      })
      .from(roomTypeAmenities)
      .innerJoin(amenities, eq(roomTypeAmenities.amenityId, amenities.id))
      .where(eq(roomTypeAmenities.roomTypeId, rt.id));

    const imageLinks = await db
      .select({
        isPrimary: roomImages.isPrimary,
        sortOrder: roomImages.sortOrder,
        assetId: mediaAssets.id,
        storagePath: mediaAssets.storagePath,
        altEn: mediaAssets.altEn,
        altAr: mediaAssets.altAr,
        captionEn: mediaAssets.captionEn,
        captionAr: mediaAssets.captionAr,
      })
      .from(roomImages)
      .innerJoin(mediaAssets, eq(roomImages.mediaAssetId, mediaAssets.id))
      .where(and(eq(roomImages.roomTypeId, rt.id), eq(mediaAssets.isArchived, false)))
      .orderBy(desc(roomImages.isPrimary), asc(roomImages.sortOrder));

    const related = await db
      .select()
      .from(roomTypes)
      .where(and(eq(roomTypes.hotelId, rt.hotelId), eq(roomTypes.isActive, true)))
      .orderBy(asc(roomTypes.displayOrder));

    res.json({
      room: { ...rt, amenities: amenityLinks, images: imageLinks },
      relatedRooms: related.filter((r) => r.id !== rt.id).slice(0, 3),
    });
  } catch (err) {
    console.error('Error fetching room detail:', err);
    res.status(500).json({ error: 'Unable to load room detail' });
  }
});

const availabilityQuerySchema = z.object({
  checkInDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  checkOutDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  adults: z.coerce.number().int().min(1).max(16).default(1),
  children: z.coerce.number().int().min(0).max(12).default(0),
  roomsCount: z.coerce.number().int().min(1).max(8).default(1),
  promotionCode: z.string().max(40).optional(),
});

publicRouter.get('/availability', async (req, res) => {
  try {
    await ensureDatabaseSeeded();
    const parsed = availabilityQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid availability parameters', details: parsed.error.flatten() });
      return;
    }

    const result = await calculateAvailabilityAndPricing(parsed.data);
    res.json(result);
  } catch (err: unknown) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'CHECKOUT_BEFORE_CHECKIN' || code === 'INVALID_DATES') {
      res.status(400).json({ error: 'Check-out date must be a valid date after check-in date.' });
      return;
    }
    if (code === 'INVALID_GUEST_COUNTS') {
      res.status(400).json({ error: 'Guest counts and room count must be valid positive integers.' });
      return;
    }
    if (code === 'PROMOTION_INVALID') {
      res.status(400).json({ error: 'Promotion code is not valid for the selected stay.' });
      return;
    }
    if (code.startsWith('STAY_LENGTH_OUT_OF_BOUNDS:')) {
      const [, minN, maxN] = code.split(':');
      res.status(400).json({ error: `Stay length must be between ${minN} and ${maxN} nights.` });
      return;
    }
    console.error('Availability check error:', err);
    res.status(500).json({ error: 'Unable to check availability' });
  }
});

const createBookingSchema = z.object({
  idempotencyKey: z.string().min(8).max(120).optional(),
  checkInDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  checkOutDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  adults: z.number().int().min(1).max(16),
  children: z.number().int().min(0).max(12).default(0),
  roomsCount: z.number().int().min(1).max(8).default(1),
  roomTypeId: z.number().int().positive(),
  promotionCode: z.string().max(40).optional(),
  locale: z.enum(['en', 'ar']).default('en'),
  guest: z.object({
    fullName: z.string().min(2).max(120),
    email: z.string().email().max(180),
    phone: z.string().min(6).max(40),
    nationality: z.string().max(80).optional(),
    marketingOptIn: z.boolean().optional(),
  }),
  specialRequests: z.string().max(1000).optional(),
});

publicRouter.post('/bookings', async (req, res) => {
  try {
    await ensureDatabaseSeeded();
    const parsed = createBookingSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid booking details', details: parsed.error.flatten() });
      return;
    }

    const result = await createReservation(parsed.data);
    // The token is the guest's proof for cancelling later. It is returned once, here, and
    // is never exposed by the lookup endpoint.
    const cancellation = issueCancellationToken(result.booking.bookingReference);
    res.status(result.deduplicated ? 200 : 201).json({
      ...result,
      cancellationToken: cancellation?.token ?? null,
      cancellationTokenExpiresAt: cancellation?.expiresAt ?? null,
    });
  } catch (err: unknown) {
    const code = err instanceof Error ? err.message : '';
    if (
      code === 'CONCURRENT_AVAILABILITY_EXHAUSTED' ||
      code === 'INSUFFICIENT_AVAILABILITY' ||
      code === 'IDEMPOTENCY_KEY_REUSED' ||
      code === 'PROMOTION_INVALID' ||
      code === 'ROOM_CAPACITY_EXCEEDED' ||
      code.startsWith('Closed') ||
      code.startsWith('Minimum') ||
      code.startsWith('Max')
    ) {
      res.status(409).json({ error: code });
      return;
    }
    if (code === 'CHECKOUT_BEFORE_CHECKIN' || code === 'INVALID_DATES' || code === 'INVALID_GUEST_COUNTS' || code === 'ROOM_TYPE_NOT_FOUND') {
      res.status(400).json({ error: code });
      return;
    }
    console.error('Booking creation error:', err);
    res.status(500).json({ error: 'Unable to complete reservation' });
  }
});

publicRouter.get('/bookings/lookup', async (req, res) => {
  try {
    await ensureDatabaseSeeded();
    const ref = String(req.query.ref || '').trim().toUpperCase();
    const email = String(req.query.email || '').trim().toLowerCase();
    if (!ref || !email) {
      res.status(400).json({ error: 'Booking reference and email are required.' });
      return;
    }

    // The email is the guest's proof of ownership for the lookup itself; it is matched
    // here and never returned, and neither is the guest's name.
    const rows = await db
      .select({ booking: bookings })
      .from(bookings)
      .innerJoin(guests, eq(bookings.guestId, guests.id))
      .where(and(eq(bookings.bookingReference, ref), eq(guests.email, email)))
      .limit(1);

    if (!rows[0]) {
      res.status(404).json({ error: 'Reservation not found.' });
      return;
    }

    const allocated = await db
      .select({
        id: bookingRooms.id,
        roomTypeNameEn: roomTypes.nameEn,
        roomTypeNameAr: roomTypes.nameAr,
        nightlyRateSnapshot: bookingRooms.nightlyRateSnapshot,
        subtotalSnapshot: bookingRooms.subtotalSnapshot,
      })
      .from(bookingRooms)
      .innerJoin(roomTypes, eq(bookingRooms.roomTypeId, roomTypes.id))
      .where(eq(bookingRooms.bookingId, rows[0].booking.id));

    // Return only the fields needed by the guest-facing reservation screen.
    // Never expose internal IDs, guest email/phone, payment metadata, or staff notes.
    const booking = rows[0].booking;
    res.json({
      booking: {
        bookingReference: booking.bookingReference,
        checkInDate: booking.checkInDate,
        checkOutDate: booking.checkOutDate,
        nights: booking.nights,
        adults: booking.adults,
        children: booking.children,
        roomsCount: booking.roomsCount,
        status: booking.status,
        currency: booking.currency,
        totalAmount: booking.totalAmount,
        locale: booking.locale,
        createdAt: booking.createdAt,
      },
      rooms: allocated,
    });
  } catch (err) {
    console.error('Booking lookup error:', err);
    res.status(500).json({ error: 'Unable to look up reservation' });
  }
});

publicRouter.post('/bookings/cancel', async (req, res) => {
  try {
    await ensureDatabaseSeeded();
    const schema = z.object({
      bookingReference: z.string().min(4).max(60),
      cancellationToken: z.string().min(10).max(200),
      reason: z.string().max(400).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid cancellation request' });
      return;
    }

    const ref = parsed.data.bookingReference.trim().toUpperCase();
    const tokenCheck = verifyCancellationToken(ref, parsed.data.cancellationToken);
    if (!tokenCheck.ok) {
      // Same answer for a wrong token and an unknown booking, so this cannot be used to
      // probe which references exist.
      res.status(tokenCheck.reason === 'not_configured' ? 503 : 403).json({
        error:
          tokenCheck.reason === 'not_configured'
            ? 'Online cancellation is not configured.'
            : 'This reservation cannot be cancelled with the details provided.',
      });
      return;
    }

    const rows = await db
      .select({ booking: bookings })
      .from(bookings)
      .where(eq(bookings.bookingReference, ref))
      .limit(1);

    const b = rows[0]?.booking;
    if (!b) {
      res.status(404).json({ error: 'Reservation not found.' });
      return;
    }
    if (!['pending_confirmation', 'confirmed'].includes(b.status)) {
      res.status(409).json({ error: 'This reservation is not eligible for online cancellation.' });
      return;
    }
    if (b.paymentStatus === 'paid' || b.paymentStatus === 'partially_paid') {
      res.status(409).json({ error: 'A refund workflow is required before this paid reservation can be cancelled.' });
      return;
    }

    const updated = await db.transaction(async (tx) => {
      const [changed] = await tx.update(bookings)
        .set({ status: 'cancelled', updatedAt: new Date() })
        .where(and(eq(bookings.id, b.id), eq(bookings.status, b.status)))
        .returning();
      if (!changed) return null;
      await tx.insert(bookingStatusHistory).values({
        bookingId: b.id,
        fromStatus: b.status,
        toStatus: 'cancelled',
        reason: parsed.data.reason || 'Cancelled by guest online',
      });
      return changed;
    });

    if (!updated) {
      res.status(409).json({ error: 'Reservation status changed; refresh and try again.' });
      return;
    }
    res.json({ booking: updated });
  } catch (err) {
    console.error('Booking cancel error:', err);
    res.status(500).json({ error: 'Unable to cancel reservation' });
  }
});

publicRouter.get('/content', async (_req, res) => {
  try {
    await ensureDatabaseSeeded();
    const pages = await db
      .select()
      .from(contentPages)
      .where(eq(contentPages.status, 'published'));
    res.json({ pages });
  } catch (err) {
    console.error('Error loading content pages:', err);
    res.status(500).json({ error: 'Unable to load content pages' });
  }
});

publicRouter.get('/content/:slug', async (req, res) => {
  try {
    await ensureDatabaseSeeded();
    const slug = String(req.params.slug || '').trim();
    const [page] = await db
      .select()
      .from(contentPages)
      .where(and(eq(contentPages.slug, slug), eq(contentPages.status, 'published')))
      .limit(1);
    if (!page) {
      res.status(404).json({ error: 'Page not found' });
      return;
    }
    res.json({ page });
  } catch (err) {
    console.error('Error loading page:', err);
    res.status(500).json({ error: 'Unable to load content page' });
  }
});

publicRouter.get('/gallery', async (_req, res) => {
  try {
    await ensureDatabaseSeeded();
    const assets = await db
      .select()
      .from(mediaAssets)
      .where(and(eq(mediaAssets.isArchived, false), eq(mediaAssets.isGalleryVisible, true)))
      .orderBy(asc(mediaAssets.sortOrder), desc(mediaAssets.createdAt));
    res.json({ assets });
  } catch (err) {
    console.error('Error loading gallery:', err);
    res.status(500).json({ error: 'Unable to load gallery' });
  }
});

publicRouter.get('/faqs', async (_req, res) => {
  try {
    await ensureDatabaseSeeded();
    const items = await db
      .select()
      .from(faqs)
      .where(eq(faqs.isPublished, true))
      .orderBy(asc(faqs.sortOrder));
    res.json({ faqs: items });
  } catch (err) {
    console.error('Error loading FAQs:', err);
    res.status(500).json({ error: 'Unable to load FAQs' });
  }
});

publicRouter.get('/reviews', async (_req, res) => {
  try {
    await ensureDatabaseSeeded();
    const items = await db
      .select()
      .from(reviews)
      .where(eq(reviews.isApproved, true))
      .orderBy(desc(reviews.createdAt));
    res.json({ reviews: items });
  } catch (err) {
    console.error('Error loading reviews:', err);
    res.status(500).json({ error: 'Unable to load reviews' });
  }
});

publicRouter.post('/reviews', async (req, res) => {
  try {
    await ensureDatabaseSeeded();
    const schema = z.object({
      guestName: z.string().min(2).max(100),
      rating: z.number().int().min(1).max(5),
      commentEn: z.string().min(5).max(1000).optional(),
      commentAr: z.string().min(5).max(1000).optional(),
      stayDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || (!parsed.data.commentEn && !parsed.data.commentAr)) {
      res.status(400).json({ error: 'Valid name, rating, and review text are required.' });
      return;
    }
    const [hotel] = await db.select().from(hotels).limit(1);
    const [created] = await db
      .insert(reviews)
      .values({
        hotelId: hotel.id,
        guestName: parsed.data.guestName.trim(),
        sourceType: 'direct_hotel',
        rating: parsed.data.rating,
        commentEn: parsed.data.commentEn?.trim() || null,
        commentAr: parsed.data.commentAr?.trim() || null,
        stayDate: parsed.data.stayDate || null,
        isApproved: false,
      })
      .returning();

    res.status(201).json({
      review: created,
      message: 'Review submitted for hotel verification.',
    });
  } catch (err) {
    console.error('Error submitting review:', err);
    res.status(500).json({ error: 'Unable to submit review' });
  }
});

publicRouter.post('/contact', async (req, res) => {
  try {
    await ensureDatabaseSeeded();
    const schema = z.object({
      fullName: z.string().min(2).max(120),
      email: z.string().email().max(180),
      phone: z.string().max(40).optional(),
      subject: z.string().min(2).max(160),
      message: z.string().min(5).max(3000),
      locale: z.enum(['en', 'ar']).default('en'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete all required contact fields.' });
      return;
    }
    const [hotel] = await db.select().from(hotels).limit(1);
    const [created] = await db
      .insert(contactMessages)
      .values({
        hotelId: hotel.id,
        fullName: parsed.data.fullName.trim(),
        email: parsed.data.email.trim().toLowerCase(),
        phone: parsed.data.phone?.trim() || null,
        subject: parsed.data.subject.trim(),
        message: parsed.data.message.trim(),
        locale: parsed.data.locale,
      })
      .returning();

    res.status(201).json({ messageRecord: created });
  } catch (err) {
    console.error('Contact message error:', err);
    res.status(500).json({ error: 'Unable to send contact message' });
  }
});

publicRouter.get('/openapi.json', (_req, res) => {
  res.json({
    openapi: '3.0.3',
    info: {
      title: 'New Midtown Cairo Hospitality Platform API',
      version: '1.0.0',
      description: 'Versioned REST API for public reservations, room availability, pricing engine, and hotel administration.',
    },
    paths: {
      '/api/v1/hotel': { get: { summary: 'Get verified hotel profile, facilities, and source-of-truth registry' } },
      '/api/v1/rooms': { get: { summary: 'List active room types with amenities and authorized photography' } },
      '/api/v1/rooms/{slug}': { get: { summary: 'Get room type detail by SEO slug' } },
      '/api/v1/availability': { get: { summary: 'Check real-time room inventory and server-calculated pricing' } },
      '/api/v1/bookings': { post: { summary: 'Create transaction-safe reservation with pricing snapshot' } },
      '/api/v1/bookings/lookup': { get: { summary: 'Lookup reservation by reference and guest email' } },
      '/api/v1/bookings/cancel': { post: { summary: 'Cancel reservation by reference and guest email' } },
      '/api/v1/content': { get: { summary: 'Get published multilingual CMS pages' } },
      '/api/v1/gallery': { get: { summary: 'Get authorized hotel gallery assets' } },
      '/api/v1/faqs': { get: { summary: 'Get published FAQs' } },
      '/api/v1/reviews': { get: { summary: 'List approved direct guest reviews' }, post: { summary: 'Submit direct review for moderation' } },
      '/api/v1/contact': { post: { summary: 'Submit inquiry to hotel front desk' } },
      '/api/v1/admin/overview': { get: { summary: 'Admin KPIs, arrivals, departures, occupancy, ADR, RevPAR' } },
      '/api/v1/admin/bookings': { get: { summary: 'List/filter reservations' }, patch: { summary: 'Update status or room assignment' } },
      '/api/v1/admin/rates': { get: { summary: 'List daily rate overrides' }, post: { summary: 'Upsert daily rate or restriction' } },
      '/api/v1/admin/media': { get: { summary: 'List media library' }, post: { summary: 'Upload authorized property photograph' } },
    },
  });
});
