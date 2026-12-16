import crypto from 'crypto';
import { and, eq, gt, inArray, lt, ne, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  bookingRooms,
  bookings,
  bookingStatusHistory,
  guests,
  hotels,
  payments,
  promotions,
  rooms,
  roomTypes,
} from '../../db/schema.ts';
import { ACTIVE_BOOKING_STATUSES, calculateAvailabilityAndPricing } from './pricingEngine.ts';
import { computeRoomTypeInventory, isSellableRoom, roomBlockReason } from './inventory.ts';

export interface CreateBookingInput {
  idempotencyKey?: string;
  checkInDate: string;
  checkOutDate: string;
  adults: number;
  children: number;
  roomsCount: number;
  roomTypeId: number;
  promotionCode?: string;
  locale: 'en' | 'ar';
  guest: {
    fullName: string;
    email: string;
    phone: string;
    nationality?: string;
    marketingOptIn?: boolean;
  };
  specialRequests?: string;
}

function generateBookingReference(): string {
  const datePart = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  const randPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `NMC-${datePart}-${randPart}`;
}

export async function createReservation(input: CreateBookingInput) {
  // Server-side availability & pricing evaluation first
  const availability = await calculateAvailabilityAndPricing({
    checkInDate: input.checkInDate,
    checkOutDate: input.checkOutDate,
    adults: input.adults,
    children: input.children,
    roomsCount: input.roomsCount,
    promotionCode: input.promotionCode,
  });

  const selectedOption = availability.options.find((o) => o.roomTypeId === input.roomTypeId);
  if (!selectedOption) {
    throw new Error('ROOM_TYPE_NOT_FOUND');
  }
  if (!selectedOption.canAccommodateRequest) {
    throw new Error(selectedOption.restrictionReason || 'INSUFFICIENT_AVAILABILITY');
  }

  const [hotel] = await db.select().from(hotels).limit(1);
  if (!hotel) {
    throw new Error('HOTEL_NOT_FOUND');
  }

  // Execute transaction with PostgreSQL advisory lock to prevent concurrent double-booking race conditions
  const created = await db.transaction(async (tx) => {
    if (input.idempotencyKey) {
      // Lock by key before checking or inserting so parallel retries cannot create two bookings.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${input.idempotencyKey}))`);
      const [existing] = await tx.select({
        booking: bookings,
        guestEmail: guests.email,
        guestName: guests.fullName,
        guestPhone: guests.phone,
        guestNationality: guests.nationality,
        guestMarketingOptIn: guests.marketingOptIn,
        roomTypeId: bookingRooms.roomTypeId,
      }).from(bookings)
        .innerJoin(guests, eq(bookings.guestId, guests.id))
        .innerJoin(bookingRooms, eq(bookingRooms.bookingId, bookings.id))
        .where(eq(bookings.idempotencyKey, input.idempotencyKey))
        .limit(1);

      if (existing) {
        const sameRequest =
          existing.booking.checkInDate === input.checkInDate &&
          existing.booking.checkOutDate === input.checkOutDate &&
          existing.booking.adults === input.adults &&
          existing.booking.children === input.children &&
          existing.booking.roomsCount === input.roomsCount &&
          existing.roomTypeId === input.roomTypeId &&
          (existing.booking.promotionCode ?? null) === (input.promotionCode?.trim().toUpperCase() ?? null) &&
          existing.booking.locale === input.locale &&
          (existing.booking.specialRequests ?? null) === (input.specialRequests?.trim() || null) &&
          existing.guestName === input.guest.fullName.trim() &&
          existing.guestEmail === input.guest.email.trim().toLowerCase() &&
          existing.guestPhone === input.guest.phone.trim() &&
          (existing.guestNationality ?? null) === (input.guest.nationality?.trim() || null) &&
          existing.guestMarketingOptIn === Boolean(input.guest.marketingOptIn);
        if (!sameRequest) throw new Error('IDEMPOTENCY_KEY_REUSED');
        return { booking: existing.booking, deduplicated: true as const };
      }
    }

    await tx.execute(sql`SELECT pg_advisory_xact_lock(${input.roomTypeId})`);

    const [rt] = await tx
      .select()
      .from(roomTypes)
      .where(and(
        eq(roomTypes.id, input.roomTypeId),
        eq(roomTypes.hotelId, hotel.id),
        eq(roomTypes.isActive, true),
      ))
      .limit(1);
    if (!rt) {
      throw new Error('ROOM_TYPE_NOT_FOUND');
    }
    const requiredGuestsPerRoom = Math.ceil((input.adults + input.children) / input.roomsCount);
    const requiredAdultsPerRoom = Math.ceil(input.adults / input.roomsCount);
    const requiredChildrenPerRoom = Math.ceil(input.children / input.roomsCount);
    if (
      rt.maxGuests < requiredGuestsPerRoom ||
      rt.maxAdults < requiredAdultsPerRoom ||
      rt.maxChildren < requiredChildrenPerRoom
    ) {
      throw new Error('ROOM_CAPACITY_EXCEEDED');
    }

    const physicalRooms = await tx
      .select()
      .from(rooms)
      .where(
        and(
          eq(rooms.hotelId, hotel.id),
          eq(rooms.roomTypeId, input.roomTypeId),
        ),
      );

    const overlappingRoomRows = await tx
      .select({
        assignedRoomId: bookingRooms.assignedRoomId,
      })
      .from(bookingRooms)
      .innerJoin(bookings, eq(bookingRooms.bookingId, bookings.id))
      .where(
        and(
          eq(bookingRooms.roomTypeId, input.roomTypeId),
          inArray(bookings.status, ACTIVE_BOOKING_STATUSES),
          lt(bookings.checkInDate, input.checkOutDate),
          gt(bookings.checkOutDate, input.checkInDate),
        ),
      );

    // Same inventory policy the availability quote used: occupied, blocked and dirty
    // units are never candidates, and units held by an overlapping active booking are
    // removed. Unassigned allocations reserve capacity separately.
    const inventory = computeRoomTypeInventory(input.roomTypeId, physicalRooms, overlappingRoomRows);
    if (inventory.availableRooms < input.roomsCount) {
      throw new Error('CONCURRENT_AVAILABILITY_EXHAUSTED');
    }
    const allocatablePhysicalRooms = inventory.sellableRooms.slice(inventory.unassignedAllocations);

    const cleanEmail = input.guest.email.trim().toLowerCase();
    const [guestRow] = await tx
      .insert(guests)
      .values({
        hotelId: hotel.id,
        fullName: input.guest.fullName.trim(),
        email: cleanEmail,
        phone: input.guest.phone.trim(),
        nationality: input.guest.nationality?.trim() || null,
        preferredLocale: input.locale,
        marketingOptIn: Boolean(input.guest.marketingOptIn),
      })
      .onConflictDoUpdate({
        target: [guests.hotelId, guests.email],
        set: {
          fullName: input.guest.fullName.trim(),
          phone: input.guest.phone.trim(),
          nationality: input.guest.nationality?.trim() || null,
          preferredLocale: input.locale,
          updatedAt: new Date(),
        },
      })
      .returning();

    const pricingConfigured = selectedOption.pricingConfigured;
    const paymentStatus = pricingConfigured
      ? hotel.directBookingPaymentMode === 'gateway'
        ? 'awaiting_payment'
        : 'unconfigured_pending'
      : 'unconfigured_pending';

    const bookingReference = generateBookingReference();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const [bookingRow] = await tx
      .insert(bookings)
      .values({
        bookingReference,
        idempotencyKey: input.idempotencyKey || null,
        hotelId: hotel.id,
        guestId: guestRow.id,
        checkInDate: input.checkInDate,
        checkOutDate: input.checkOutDate,
        nights: availability.nights,
        adults: input.adults,
        children: input.children,
        roomsCount: input.roomsCount,
        status: 'pending_confirmation',
        paymentStatus,
        currency: selectedOption.currency,
        subtotalAmount:
          selectedOption.subtotalAllRooms !== null ? String(selectedOption.subtotalAllRooms) : null,
        taxAmount: selectedOption.taxAmount !== null ? String(selectedOption.taxAmount) : null,
        discountAmount: String(selectedOption.discountAmount),
        totalAmount: selectedOption.totalAmount !== null ? String(selectedOption.totalAmount) : null,
        pricingSnapshot: {
          pricingConfigured,
          nightlyBreakdown: selectedOption.nightlyBreakdown,
          averageNightlyRate: selectedOption.averageNightlyRate,
          taxRatePercent: availability.hotelConfig.taxRatePercent,
          cityTaxPerNight: availability.hotelConfig.cityTaxPerNight,
          capturedAt: new Date().toISOString(),
        },
        promotionCode: input.promotionCode?.trim().toUpperCase() || null,
        specialRequests: input.specialRequests?.trim() || null,
        sourceChannel: 'direct_web',
        locale: input.locale,
        expiresAt,
      })
      .returning();

    const perRoomCapacity = requiredGuestsPerRoom;
    const usedRoomIds = new Set<number>();
    for (let i = 0; i < input.roomsCount; i++) {
      const assignedRoom = allocatablePhysicalRooms[i];
      if (assignedRoom) {
        // Belt and braces inside the lock: never hand out the same unit twice.
        if (!isSellableRoom(assignedRoom) || usedRoomIds.has(assignedRoom.id)) {
          throw new Error('CONCURRENT_AVAILABILITY_EXHAUSTED');
        }
        usedRoomIds.add(assignedRoom.id);
      }
      await tx.insert(bookingRooms).values({
        bookingId: bookingRow.id,
        roomTypeId: rt.id,
        assignedRoomId: assignedRoom?.id ?? null,
        nightlyRateSnapshot:
          selectedOption.averageNightlyRate !== null
            ? String(selectedOption.averageNightlyRate)
            : null,
        subtotalSnapshot:
          selectedOption.subtotalPerRoom !== null ? String(selectedOption.subtotalPerRoom) : null,
        guestsAllocated: perRoomCapacity,
      });
    }

    await tx.insert(bookingStatusHistory).values({
      bookingId: bookingRow.id,
      fromStatus: null,
      toStatus: 'pending_confirmation',
      reason: pricingConfigured
        ? 'Reservation created online awaiting hotel confirmation'
        : 'Availability request created online (official rate pending owner configuration)',
    });

    if (pricingConfigured && selectedOption.totalAmount !== null) {
      await tx.insert(payments).values({
        bookingId: bookingRow.id,
        provider: process.env['PAYMENT_PROVIDER'] || 'manual',
        amount: String(selectedOption.totalAmount),
        currency: selectedOption.currency,
        status: 'pending',
        metadata: { mode: hotel.directBookingPaymentMode },
      });
    }

    if (input.promotionCode?.trim()) {
      const code = input.promotionCode.trim().toUpperCase();
      const [reservedPromotion] = await tx.update(promotions)
        .set({ currentUses: sql`${promotions.currentUses} + 1` })
        .where(and(
          eq(promotions.code, code),
          eq(promotions.isActive, true),
          sql`(${promotions.maxUses} IS NULL OR ${promotions.currentUses} < ${promotions.maxUses})`,
          sql`(${promotions.validFrom} IS NULL OR ${promotions.validFrom} <= ${input.checkInDate}::date)`,
          sql`(${promotions.validTo} IS NULL OR ${promotions.validTo} >= (${input.checkOutDate}::date - 1))`,
        ))
        .returning({ id: promotions.id });
      if (!reservedPromotion) throw new Error('PROMOTION_INVALID');
    }

    return {
      booking: bookingRow,
      guest: guestRow,
      roomType: rt,
    };
  });

  if ('deduplicated' in created && created.deduplicated) {
    return { booking: created.booking, deduplicated: true };
  }
  return { ...created, deduplicated: false };
}

export interface ManualRoomAssignmentInput {
  bookingId: number;
  bookingRoomId: number;
  /** null clears the allocation and leaves the unit unassigned. */
  assignedRoomId: number | null;
}

export type ManualRoomAssignmentResult =
  | { ok: true }
  | { ok: false; error: string };

/**
 * Front-desk assignment of a physical unit to one booking-room allocation.
 *
 * Enforces the same inventory policy as online booking: the unit must belong to the same
 * hotel and room type, must not be out of service, archived, in maintenance or inspecting,
 * and must not already be held by another active booking for overlapping dates.
 */
export async function assignPhysicalRoomToBooking(
  input: ManualRoomAssignmentInput,
): Promise<ManualRoomAssignmentResult> {
  return db.transaction(async (tx) => {
    const [target] = await tx
      .select({ bookingRoom: bookingRooms, booking: bookings })
      .from(bookingRooms)
      .innerJoin(bookings, eq(bookingRooms.bookingId, bookings.id))
      .where(and(eq(bookingRooms.id, input.bookingRoomId), eq(bookingRooms.bookingId, input.bookingId)))
      .limit(1);
    if (!target) {
      return { ok: false as const, error: 'BOOKING_ROOM_NOT_FOUND' };
    }

    await tx.execute(sql`SELECT pg_advisory_xact_lock(${target.bookingRoom.roomTypeId})`);

    if (input.assignedRoomId === null) {
      await tx
        .update(bookingRooms)
        .set({ assignedRoomId: null })
        .where(eq(bookingRooms.id, input.bookingRoomId));
      return { ok: true as const };
    }

    const [room] = await tx.select().from(rooms).where(eq(rooms.id, input.assignedRoomId)).limit(1);
    if (!room) {
      return { ok: false as const, error: 'ROOM_NOT_FOUND' };
    }
    if (room.hotelId !== target.booking.hotelId) {
      return { ok: false as const, error: 'ROOM_WRONG_HOTEL' };
    }
    if (room.roomTypeId !== target.bookingRoom.roomTypeId) {
      return { ok: false as const, error: 'ROOM_WRONG_ROOM_TYPE' };
    }

    const blockReason = roomBlockReason(room);
    if (blockReason) {
      return { ok: false as const, error: `ROOM_OUT_OF_INVENTORY: ${blockReason}` };
    }
    if (room.status === 'occupied' && target.booking.status !== 'checked_in') {
      // Occupied units are only assignable while recording the checked-in guest's unit.
      return { ok: false as const, error: 'ROOM_OCCUPIED' };
    }

    const [conflict] = await tx
      .select({ id: bookingRooms.id })
      .from(bookingRooms)
      .innerJoin(bookings, eq(bookingRooms.bookingId, bookings.id))
      .where(
        and(
          eq(bookingRooms.assignedRoomId, room.id),
          ne(bookingRooms.id, input.bookingRoomId),
          inArray(bookings.status, ACTIVE_BOOKING_STATUSES),
          lt(bookings.checkInDate, target.booking.checkOutDate),
          gt(bookings.checkOutDate, target.booking.checkInDate),
        ),
      )
      .limit(1);
    if (conflict) {
      return { ok: false as const, error: 'ROOM_ALREADY_ASSIGNED' };
    }

    await tx
      .update(bookingRooms)
      .set({ assignedRoomId: room.id })
      .where(eq(bookingRooms.id, input.bookingRoomId));
    return { ok: true as const };
  });
}
