import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns';
import { and, asc, eq, gt, inArray, lt, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { computeRoomTypeInventory } from './inventory.ts';
import {
  bookingRooms,
  bookings,
  hotels,
  pricingRules,
  promotions,
  roomRates,
  rooms,
  roomTypes,
} from '../../db/schema.ts';

export interface AvailabilitySearchInput {
  checkInDate: string; // YYYY-MM-DD
  checkOutDate: string; // YYYY-MM-DD
  adults: number;
  children: number;
  roomsCount: number;
  promotionCode?: string;
}

export interface NightlyRateItem {
  date: string;
  rate: number | null;
  source: 'daily_override' | 'weekend_rate' | 'base_rate' | 'unconfigured';
}

export interface RoomAvailabilityOption {
  roomTypeId: number;
  slug: string;
  nameEn: string;
  nameAr: string;
  shortDescEn: string;
  shortDescAr: string;
  areaSqm: number;
  maxGuests: number;
  maxAdults: number;
  maxChildren: number;
  bedConfigEn: string;
  bedConfigAr: string;
  viewType: string | null;
  totalPhysicalRooms: number;
  occupiedRooms: number;
  availableRooms: number;
  canAccommodateRequest: boolean;
  restrictionReason: string | null;
  currency: string;
  pricingConfigured: boolean;
  nightlyBreakdown: NightlyRateItem[];
  averageNightlyRate: number | null;
  subtotalPerRoom: number | null;
  subtotalAllRooms: number | null;
  discountAmount: number;
  taxAmount: number | null;
  totalAmount: number | null;
}

export interface PricingRuleLike {
  ruleType: string;
  startDate: string | null;
  endDate: string | null;
  minNights: number | null;
  adjustmentType: string;
  adjustmentValue: string | number;
}

export const SUPPORTED_PRICING_RULE_TYPES = ['seasonal', 'weekend', 'length_of_stay'] as const;

/** Thu/Fri/Sat nights are the weekend this hotel prices; Sunday-Wednesday are not. */
export function isWeekendNight(date: string): boolean {
  const dayOfWeek = parseISO(date).getDay();
  return dayOfWeek === 4 || dayOfWeek === 5 || dayOfWeek === 6;
}

/**
 * A rule whose type has no defined semantics must stop the quote instead of being ignored,
 * because ignoring it silently quotes a rate the hotel never configured.
 */
export function hasUnsupportedPricingRule(rules: readonly { ruleType: string }[]): boolean {
  return rules.some(
    (rule) => !SUPPORTED_PRICING_RULE_TYPES.includes(rule.ruleType as (typeof SUPPORTED_PRICING_RULE_TYPES)[number]),
  );
}

/**
 * One night's rate after every active rule, in rule order: percent adjustments compound on
 * the running value, fixed adjustments add to it, and a night never goes below zero.
 */
export function applyPricingRulesToNightlyRate(
  baseRate: number,
  rules: readonly PricingRuleLike[],
  date: string,
  nights: number,
): number {
  let value = baseRate;
  for (const rule of rules) {
    const inRange = (!rule.startDate || date >= rule.startDate) && (!rule.endDate || date <= rule.endDate);
    const minNightsOk = !rule.minNights || nights >= rule.minNights;
    const typeMatches =
      rule.ruleType === 'seasonal' ||
      rule.ruleType === 'length_of_stay' ||
      (rule.ruleType === 'weekend' && isWeekendNight(date));
    if (!inRange || !minNightsOk || !typeMatches) continue;
    const adjustment = Number(rule.adjustmentValue);
    if (rule.adjustmentType === 'percent') {
      value = value * (1 + adjustment / 100);
    } else {
      value = value + adjustment;
    }
  }
  return Math.max(0, Number(value.toFixed(2)));
}

export interface PromotionEligibilityLike {
  validFrom: string | null;
  validTo: string | null;
  maxUses: number | null;
  currentUses: number;
  discountType: string;
  discountValue: string | number;
}

export type PromotionRejection =
  | 'PROMOTION_NOT_STARTED'
  | 'PROMOTION_EXPIRED'
  | 'PROMOTION_EXHAUSTED'
  | 'PROMOTION_DISCOUNT_INVALID';

/**
 * Promotion dates describe eligible stay nights and checkout is exclusive, so the last
 * stay night - not the checkout date - has to fall inside the window.
 */
export function promotionRejectionReason(
  promo: PromotionEligibilityLike,
  checkInDate: string,
  checkOutDate: string,
): PromotionRejection | null {
  const lastStayNight = enumerateStayDates(checkInDate, checkOutDate).slice(-1)[0] ?? checkInDate;
  if (promo.validFrom && checkInDate < promo.validFrom) return 'PROMOTION_NOT_STARTED';
  if (promo.validTo && lastStayNight > promo.validTo) return 'PROMOTION_EXPIRED';
  if (promo.maxUses !== null && promo.currentUses >= promo.maxUses) return 'PROMOTION_EXHAUSTED';
  const discountValue = Number(promo.discountValue);
  const discountValid =
    Number.isFinite(discountValue) &&
    discountValue >= 0 &&
    (promo.discountType === 'fixed' || (promo.discountType === 'percent' && discountValue <= 100));
  if (!discountValid) return 'PROMOTION_DISCOUNT_INVALID';
  return null;
}

export const ACTIVE_BOOKING_STATUSES = ['pending_confirmation', 'confirmed', 'checked_in'];

export function enumerateStayDates(checkInDate: string, checkOutDate: string): string[] {
  const start = parseISO(checkInDate);
  const end = parseISO(checkOutDate);
  const nights = differenceInCalendarDays(end, start);
  const dates: string[] = [];
  for (let i = 0; i < nights; i++) {
    dates.push(format(addDays(start, i), 'yyyy-MM-dd'));
  }
  return dates;
}

export async function calculateAvailabilityAndPricing(
  input: AvailabilitySearchInput,
): Promise<{
  nights: number;
  hotelConfig: {
    minStayNights: number;
    maxStayNights: number;
    defaultCurrency: string;
    taxRatePercent: number | null;
    cityTaxPerNight: number | null;
    directBookingPaymentMode: string;
  };
  options: RoomAvailabilityOption[];
}> {
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  if (!datePattern.test(input.checkInDate) || !datePattern.test(input.checkOutDate)) {
    throw new Error('INVALID_DATES');
  }
  const start = parseISO(input.checkInDate);
  const end = parseISO(input.checkOutDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) ||
      format(start, 'yyyy-MM-dd') !== input.checkInDate || format(end, 'yyyy-MM-dd') !== input.checkOutDate) {
    throw new Error('INVALID_DATES');
  }
  if (!Number.isInteger(input.adults) || input.adults < 1 || !Number.isInteger(input.children) || input.children < 0 ||
      !Number.isInteger(input.roomsCount) || input.roomsCount < 1) {
    throw new Error('INVALID_GUEST_COUNTS');
  }
  const nights = differenceInCalendarDays(end, start);
  if (nights <= 0) {
    throw new Error('CHECKOUT_BEFORE_CHECKIN');
  }

  const [hotel] = await db.select().from(hotels).limit(1);
  if (!hotel) {
    throw new Error('HOTEL_NOT_FOUND');
  }

  if (nights < hotel.minStayNights || nights > hotel.maxStayNights) {
    throw new Error(`STAY_LENGTH_OUT_OF_BOUNDS:${hotel.minStayNights}:${hotel.maxStayNights}`);
  }

  const stayDates = enumerateStayDates(input.checkInDate, input.checkOutDate);

  const activeRoomTypes = await db
    .select()
    .from(roomTypes)
    .where(and(eq(roomTypes.hotelId, hotel.id), eq(roomTypes.isActive, true)));

  const allPhysicalRooms = await db
    .select()
    .from(rooms)
    .where(eq(rooms.hotelId, hotel.id));

  // Count overlapping occupied room units per roomTypeId
  const overlappingRows = await db
    .select({
      roomTypeId: bookingRooms.roomTypeId,
      assignedRoomId: bookingRooms.assignedRoomId,
    })
    .from(bookingRooms)
    .innerJoin(bookings, eq(bookingRooms.bookingId, bookings.id))
    .where(
      and(
        eq(bookings.hotelId, hotel.id),
        inArray(bookings.status, ACTIVE_BOOKING_STATUSES),
        lt(bookings.checkInDate, input.checkOutDate),
        gt(bookings.checkOutDate, input.checkInDate),
      ),
    );

  const rateRows = await db
    .select()
    .from(roomRates)
    .where(
      and(
        inArray(roomRates.rateDate, stayDates),
      ),
    );

  const activeRules = await db
    .select()
    .from(pricingRules)
    .where(and(eq(pricingRules.hotelId, hotel.id), eq(pricingRules.isActive, true)))
    .orderBy(asc(pricingRules.id));

  // Never silently quote a rate when an active legacy rule has no defined semantics.
  if (hasUnsupportedPricingRule(activeRules)) {
    throw new Error('UNSUPPORTED_PRICING_RULE');
  }

  let activePromo: typeof promotions.$inferSelect | null = null;
  if (input.promotionCode && input.promotionCode.trim()) {
    const code = input.promotionCode.trim().toUpperCase();
    const [promo] = await db
      .select()
      .from(promotions)
      .where(and(eq(promotions.code, code), eq(promotions.isActive, true)))
      .limit(1);
    if (promo) {
      const rejection = promotionRejectionReason(promo, input.checkInDate, input.checkOutDate);
      if (rejection) {
        throw new Error('PROMOTION_INVALID');
      }
      activePromo = promo;
    } else {
      throw new Error('PROMOTION_INVALID');
    }
  }

  const taxPct = hotel.taxRatePercent !== null ? Number(hotel.taxRatePercent) : null;
  const cityTax = hotel.cityTaxPerNight !== null ? Number(hotel.cityTaxPerNight) : 0;

  const totalGuests = input.adults + input.children;
  const requiredCapacityPerRoom = Math.ceil(totalGuests / input.roomsCount);
  const requiredAdultsPerRoom = Math.ceil(input.adults / input.roomsCount);

  const options: RoomAvailabilityOption[] = activeRoomTypes
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .map((rt) => {
      // Inventory policy is shared with reservation allocation (bookingService), so a room
      // marked occupied, blocked or dirty is never quoted as sellable here either.
      const activeRoomBookings = overlappingRows.filter((row) => row.roomTypeId === rt.id);
      const inventory = computeRoomTypeInventory(rt.id, allPhysicalRooms, activeRoomBookings);
      const totalPhysicalRooms = inventory.totalPhysicalRooms;
      const occupiedRooms = inventory.occupiedRooms;

      const rtRates = rateRows.filter((r) => r.roomTypeId === rt.id);
      const rateByDate = new Map(rtRates.map((r) => [r.rateDate, r]));

      let minCapableInventory = inventory.availableRooms;
      let restrictionReason: string | null = null;

      // Check date-level restrictions & overrides
      const checkInRate = rateByDate.get(input.checkInDate);
      if (checkInRate?.closedToArrival) {
        restrictionReason = 'Closed to arrival on selected check-in date';
      }

      for (const d of stayDates) {
        const dayRate = rateByDate.get(d);
        if (dayRate?.isClosed) {
          restrictionReason = `Closed for booking on ${d}`;
        }
        if (dayRate?.minStayNights && nights < dayRate.minStayNights) {
          restrictionReason = `Minimum ${dayRate.minStayNights} nights stay required`;
        }
        if (dayRate?.inventoryOverride !== null && dayRate?.inventoryOverride !== undefined) {
          const overrideAvail = Math.max(0, dayRate.inventoryOverride - occupiedRooms);
          minCapableInventory = Math.min(minCapableInventory, overrideAvail);
        }
      }

      const requiredChildrenPerRoom = Math.ceil(input.children / input.roomsCount);
      const capacityOk = rt.maxGuests >= requiredCapacityPerRoom &&
        rt.maxAdults >= requiredAdultsPerRoom && rt.maxChildren >= requiredChildrenPerRoom;
      if (!capacityOk && !restrictionReason) {
        restrictionReason = `Max ${rt.maxGuests} guest(s) per room`;
      }

      const availableRooms = restrictionReason ? 0 : minCapableInventory;
      const canAccommodateRequest =
        !restrictionReason && capacityOk && availableRooms >= input.roomsCount;

      // Nightly pricing calculation (strictly from configured DB rates; never fabricated)
      const nightlyBreakdown: NightlyRateItem[] = stayDates.map((d) => {
        const dayRate = rateByDate.get(d);
        if (dayRate?.nightlyRate !== null && dayRate?.nightlyRate !== undefined) {
          return { date: d, rate: Number(dayRate.nightlyRate), source: 'daily_override' };
        }
        const dayOfWeek = parseISO(d).getDay();
        const isWeekend = dayOfWeek === 4 || dayOfWeek === 5 || dayOfWeek === 6;
        if (isWeekend && rt.weekendRate !== null) {
          return { date: d, rate: Number(rt.weekendRate), source: 'weekend_rate' };
        }
        if (rt.baseRate !== null) {
          return { date: d, rate: Number(rt.baseRate), source: 'base_rate' };
        }
        return { date: d, rate: null, source: 'unconfigured' };
      });

      const pricingConfigured = nightlyBreakdown.every((n) => n.rate !== null);

      let subtotalPerRoom: number | null = null;
      let averageNightlyRate: number | null = null;
      let subtotalAllRooms: number | null = null;
      let discountAmount = 0;
      let taxAmount: number | null = null;
      let totalAmount: number | null = null;

      if (pricingConfigured) {
        const adjustedNights = nightlyBreakdown.map((n) =>
          applyPricingRulesToNightlyRate(n.rate as number, activeRules, n.date, nights),
        );

        subtotalPerRoom = Number(adjustedNights.reduce((s, v) => s + v, 0).toFixed(2));
        averageNightlyRate = Number((subtotalPerRoom / nights).toFixed(2));
        subtotalAllRooms = Number((subtotalPerRoom * input.roomsCount).toFixed(2));

        if (activePromo) {
          const dv = Number(activePromo.discountValue);
          if (activePromo.discountType === 'percent') {
            discountAmount = Number(((subtotalAllRooms * dv) / 100).toFixed(2));
          } else {
            discountAmount = Math.min(subtotalAllRooms, dv);
          }
        }

        const taxableBase = Math.max(0, subtotalAllRooms - discountAmount);
        const pctTax = taxPct !== null ? Number(((taxableBase * taxPct) / 100).toFixed(2)) : 0;
        const nightlyCityTax = Number((cityTax * nights * input.roomsCount).toFixed(2));
        taxAmount = Number((pctTax + nightlyCityTax).toFixed(2));
        totalAmount = Number((taxableBase + taxAmount).toFixed(2));
      }

      return {
        roomTypeId: rt.id,
        slug: rt.slug,
        nameEn: rt.nameEn,
        nameAr: rt.nameAr,
        shortDescEn: rt.shortDescEn,
        shortDescAr: rt.shortDescAr,
        areaSqm: rt.areaSqm,
        maxGuests: rt.maxGuests,
        maxAdults: rt.maxAdults,
        maxChildren: rt.maxChildren,
        bedConfigEn: rt.bedConfigEn,
        bedConfigAr: rt.bedConfigAr,
        viewType: rt.viewType,
        totalPhysicalRooms,
        occupiedRooms,
        availableRooms,
        canAccommodateRequest,
        restrictionReason,
        currency: rt.currency || hotel.defaultCurrency,
        pricingConfigured,
        nightlyBreakdown,
        averageNightlyRate,
        subtotalPerRoom,
        subtotalAllRooms,
        discountAmount,
        taxAmount,
        totalAmount,
      };
    });

  return {
    nights,
    hotelConfig: {
      minStayNights: hotel.minStayNights,
      maxStayNights: hotel.maxStayNights,
      defaultCurrency: hotel.defaultCurrency,
      taxRatePercent: taxPct,
      cityTaxPerNight: hotel.cityTaxPerNight !== null ? Number(hotel.cityTaxPerNight) : null,
      directBookingPaymentMode: hotel.directBookingPaymentMode,
    },
    options,
  };
}
