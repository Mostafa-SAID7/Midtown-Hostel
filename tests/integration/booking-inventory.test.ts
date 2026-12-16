import assert from 'node:assert/strict';
import test from 'node:test';

/**
 * Integration tests for the booking inventory and pricing paths.
 *
 * They need a real Postgres, because the thing under test is what the database does under
 * concurrency: advisory locks, overlapping date ranges, conditional usage counters. Point
 * TEST_DATABASE_URL at a scratch database (created from drizzle/, never production) and
 * run `npm run test:integration`.
 */
const databaseUrl = process.env['TEST_DATABASE_URL'];
if (databaseUrl) process.env['DATABASE_URL'] = databaseUrl;
const skip = databaseUrl ? false : 'TEST_DATABASE_URL is not set';

const { ensureDatabaseSeeded } = await import('../../src/server/seed/seedData.ts');
const { createReservation } = await import('../../src/server/modules/bookingService.ts');
const { calculateAvailabilityAndPricing } = await import('../../src/server/modules/pricingEngine.ts');
const { db, pool } = await import('../../src/db/index.ts');
const { and, eq, inArray } = await import('drizzle-orm');
const { bookingRooms, bookings, hotels, promotions, rooms, roomTypes } = await import(
  '../../src/db/schema.ts'
);

async function resetBookings(hotelId: number) {
  const existing = await db.select({ id: bookings.id }).from(bookings).where(eq(bookings.hotelId, hotelId));
  const ids = existing.map((row) => row.id);
  if (ids.length > 0) {
    await db.delete(bookingRooms).where(inArray(bookingRooms.bookingId, ids));
    await db.delete(bookings).where(inArray(bookings.id, ids));
  }
  await db.delete(promotions);
}

function bookingInput(roomTypeId: number, email: string, extra: Record<string, unknown> = {}) {
  return {
    checkInDate: '2027-03-10',
    checkOutDate: '2027-03-12',
    adults: 1,
    children: 0,
    roomsCount: 1,
    roomTypeId,
    locale: 'en' as const,
    guest: { fullName: 'Test Guest', email, phone: '+201000000000' },
    ...extra,
  };
}

test('integration: booking inventory and pricing', { skip }, async (t) => {
  await ensureDatabaseSeeded();
  const [hotel] = await db.select().from(hotels).limit(1);
  assert.ok(hotel, 'the seed must create a hotel');
  await resetBookings(hotel.id);

  const [roomType] = await db
    .select()
    .from(roomTypes)
    .where(and(eq(roomTypes.hotelId, hotel.id), eq(roomTypes.isActive, true)))
    .limit(1);
  assert.ok(roomType, 'the seed must create an active room type');
  const typeRooms = await db
    .select()
    .from(rooms)
    .where(and(eq(rooms.hotelId, hotel.id), eq(rooms.roomTypeId, roomType.id)));
  assert.ok(typeRooms.length >= 2, 'this test needs at least two physical units');

  const makeAllSellable = async () => {
    await db
      .update(rooms)
      .set({ status: 'available', housekeepingStatus: 'clean' })
      .where(and(eq(rooms.hotelId, hotel.id), eq(rooms.roomTypeId, roomType.id)));
  };

  await t.test('an occupied unit is never quoted as available', async () => {
    await makeAllSellable();
    const total = typeRooms.length;
    const [first] = typeRooms;
    await db.update(rooms).set({ status: 'occupied' }).where(eq(rooms.id, first.id));

    const forWholeType = await calculateAvailabilityAndPricing({
      checkInDate: '2027-03-10',
      checkOutDate: '2027-03-12',
      adults: 1,
      children: 0,
      roomsCount: total,
    });
    const option = forWholeType.options.find((o) => o.roomTypeId === roomType.id);
    assert.equal(option?.availableRooms, total - 1);
    assert.equal(option?.canAccommodateRequest, false);

    const forRemainder = await calculateAvailabilityAndPricing({
      checkInDate: '2027-03-10',
      checkOutDate: '2027-03-12',
      adults: 1,
      children: 0,
      roomsCount: total - 1,
    });
    assert.equal(forRemainder.options.find((o) => o.roomTypeId === roomType.id)?.canAccommodateRequest, true);

    await makeAllSellable();
  });

  await t.test('concurrent reservations never share a physical unit', async () => {
    await makeAllSellable();
    await resetBookings(hotel.id);
    const attempts = typeRooms.length + 1;

    const results = await Promise.allSettled(
      Array.from({ length: attempts }, (_, index) =>
        createReservation(bookingInput(roomType.id, `race${index}@example.test`)),
      ),
    );

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    assert.equal(fulfilled.length, typeRooms.length, 'exactly as many reservations as units');
    assert.equal(rejected.length, 1, 'one reservation must lose the race');
    assert.match(String(rejected[0].reason?.message ?? rejected[0].reason), /CONCURRENT_AVAILABILITY_EXHAUSTED|INSUFFICIENT_AVAILABILITY/);

    const allocated = await db
      .select({ assignedRoomId: bookingRooms.assignedRoomId })
      .from(bookingRooms)
      .innerJoin(bookings, eq(bookingRooms.bookingId, bookings.id))
      .where(and(eq(bookings.hotelId, hotel.id), eq(bookingRooms.roomTypeId, roomType.id)));
    const ids = allocated.map((row) => row.assignedRoomId).filter((id): id is number => id !== null);
    assert.equal(ids.length, typeRooms.length);
    assert.equal(new Set(ids).size, ids.length, 'no physical unit may be assigned twice');
  });

  await t.test('a promotion stops at its usage limit', async () => {
    await makeAllSellable();
    await resetBookings(hotel.id);
    const [promo] = await db
      .insert(promotions)
      .values({
        hotelId: hotel.id,
        code: 'ONCEONLY',
        nameEn: 'Once only',
        nameAr: 'Once',
        discountType: 'percent',
        discountValue: '10',
        maxUses: 1,
        currentUses: 0,
        isActive: true,
      })
      .returning();

    await createReservation(bookingInput(roomType.id, 'promo1@example.test', { promotionCode: 'ONCEONLY' }));
    const [afterFirst] = await db.select().from(promotions).where(eq(promotions.id, promo.id));
    assert.equal(afterFirst.currentUses, 1);

    await assert.rejects(
      () => createReservation(bookingInput(roomType.id, 'promo2@example.test', { promotionCode: 'ONCEONLY' })),
      /PROMOTION_INVALID/,
    );
    const [afterSecond] = await db.select().from(promotions).where(eq(promotions.id, promo.id));
    assert.equal(afterSecond.currentUses, 1, 'a refused booking must not consume a use');
  });

  await t.test('the same idempotency key returns one reservation, a changed payload is refused', async () => {
    await makeAllSellable();
    await resetBookings(hotel.id);
    const key = 'test-idem-key-1';
    const first = await createReservation(
      bookingInput(roomType.id, 'idem@example.test', { idempotencyKey: key }),
    );
    const second = await createReservation(
      bookingInput(roomType.id, 'idem@example.test', { idempotencyKey: key }),
    );
    assert.equal(second.deduplicated, true);
    assert.equal(second.booking.id, first.booking.id);

    const count = await db
      .select({ id: bookings.id })
      .from(bookings)
      .where(eq(bookings.idempotencyKey, key));
    assert.equal(count.length, 1);

    await assert.rejects(
      () =>
        createReservation(
          bookingInput(roomType.id, 'idem@example.test', { idempotencyKey: key, specialRequests: 'late arrival' }),
        ),
      /IDEMPOTENCY_KEY_REUSED/,
    );
  });

  await t.test('a closed date is refused instead of quoted', async () => {
    await makeAllSellable();
    await resetBookings(hotel.id);
    const { roomRates } = await import('../../src/db/schema.ts');
    await db.insert(roomRates).values({
      roomTypeId: roomType.id,
      rateDate: '2027-04-01',
      isClosed: true,
    });
    try {
      const result = await calculateAvailabilityAndPricing({
        checkInDate: '2027-04-01',
        checkOutDate: '2027-04-02',
        adults: 1,
        children: 0,
        roomsCount: 1,
      });
      const option = result.options.find((o) => o.roomTypeId === roomType.id);
      assert.equal(option?.canAccommodateRequest, false);
      assert.match(String(option?.restrictionReason), /Closed/);
      await assert.rejects(
        () => createReservation(bookingInput(roomType.id, 'closed@example.test', {
          checkInDate: '2027-04-01',
          checkOutDate: '2027-04-02',
        })),
        /Closed/,
      );
    } finally {
      await db.delete(roomRates).where(eq(roomRates.rateDate, '2027-04-01'));
    }
  });

  await pool.end();
});
