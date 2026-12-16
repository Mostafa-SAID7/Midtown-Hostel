import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyPricingRulesToNightlyRate,
  enumerateStayDates,
  hasUnsupportedPricingRule,
  isWeekendNight,
  promotionRejectionReason,
  type PricingRuleLike,
} from '../src/server/modules/pricingEngine.ts';

function rule(overrides: Partial<PricingRuleLike> = {}): PricingRuleLike {
  return {
    ruleType: 'seasonal',
    startDate: null,
    endDate: null,
    minNights: null,
    adjustmentType: 'percent',
    adjustmentValue: 10,
    ...overrides,
  };
}

test('stay dates are the nights slept, never the checkout day', () => {
  assert.deepEqual(enumerateStayDates('2026-12-30', '2027-01-02'), ['2026-12-30', '2026-12-31', '2027-01-01']);
  assert.deepEqual(enumerateStayDates('2026-12-30', '2026-12-31'), ['2026-12-30']);
  assert.deepEqual(enumerateStayDates('2026-12-30', '2026-12-30'), []);
});

test('weekend nights are Thursday, Friday and Saturday', () => {
  assert.equal(isWeekendNight('2026-12-17'), true); // Thursday
  assert.equal(isWeekendNight('2026-12-18'), true); // Friday
  assert.equal(isWeekendNight('2026-12-19'), true); // Saturday
  assert.equal(isWeekendNight('2026-12-20'), false); // Sunday
  assert.equal(isWeekendNight('2026-12-16'), false); // Wednesday
});

test('a percent rule applies only to the nights it covers', () => {
  const rules = [rule({ startDate: '2026-12-18', endDate: '2026-12-19', adjustmentValue: 20 })];
  assert.equal(applyPricingRulesToNightlyRate(100, rules, '2026-12-17', 2), 100);
  assert.equal(applyPricingRulesToNightlyRate(100, rules, '2026-12-18', 2), 120);
  assert.equal(applyPricingRulesToNightlyRate(100, rules, '2026-12-20', 2), 100);
});

test('a weekend rule leaves weekdays alone', () => {
  const rules = [rule({ ruleType: 'weekend', adjustmentType: 'fixed', adjustmentValue: 25 })];
  assert.equal(applyPricingRulesToNightlyRate(100, rules, '2026-12-18', 1), 125); // Friday
  assert.equal(applyPricingRulesToNightlyRate(100, rules, '2026-12-16', 1), 100); // Wednesday
});

test('percent adjustments compound in rule order and fixed ones add', () => {
  const rules = [
    rule({ ruleType: 'seasonal', adjustmentType: 'percent', adjustmentValue: 10 }),
    rule({ ruleType: 'seasonal', adjustmentType: 'percent', adjustmentValue: 10 }),
    rule({ ruleType: 'length_of_stay', adjustmentType: 'fixed', adjustmentValue: -20 }),
  ];
  // 100 -> 110 -> 121 -> 101
  assert.equal(applyPricingRulesToNightlyRate(100, rules, '2026-12-16', 3), 101);
});

test('a length-of-stay rule waits for the minimum nights', () => {
  const rules = [rule({ ruleType: 'length_of_stay', minNights: 4, adjustmentValue: -15 })];
  assert.equal(applyPricingRulesToNightlyRate(200, rules, '2026-12-16', 3), 200);
  assert.equal(applyPricingRulesToNightlyRate(200, rules, '2026-12-16', 4), 170);
});

test('a night never goes below zero', () => {
  const rules = [rule({ adjustmentType: 'fixed', adjustmentValue: -500 })];
  assert.equal(applyPricingRulesToNightlyRate(120, rules, '2026-12-16', 1), 0);
});

test('a rule type with no defined semantics stops the quote', () => {
  assert.equal(hasUnsupportedPricingRule([rule({ ruleType: 'seasonal' })]), false);
  assert.equal(hasUnsupportedPricingRule([rule({ ruleType: 'weekend' }), rule({ ruleType: 'length_of_stay' })]), false);
  assert.equal(hasUnsupportedPricingRule([rule({ ruleType: 'occupancy' })]), true);
});

test('a promotion window is compared against stay nights, not checkout', () => {
  const promo = {
    validFrom: '2026-12-01',
    validTo: '2026-12-31',
    maxUses: null,
    currentUses: 0,
    discountType: 'percent',
    discountValue: 10,
  };
  // Checkout on Jan 1 is fine: the last night is Dec 31.
  assert.equal(promotionRejectionReason(promo, '2026-12-30', '2027-01-01'), null);
  // Checkout Jan 2 is not: the night of Jan 1 falls outside the window.
  assert.equal(promotionRejectionReason(promo, '2026-12-31', '2027-01-02'), 'PROMOTION_EXPIRED');
  assert.equal(promotionRejectionReason(promo, '2026-11-30', '2026-12-02'), 'PROMOTION_NOT_STARTED');
});

test('a promotion stops at its usage limit', () => {
  const base = { validFrom: null, validTo: null, discountType: 'percent', discountValue: 10 };
  assert.equal(promotionRejectionReason({ ...base, maxUses: 5, currentUses: 4 }, '2026-12-10', '2026-12-11'), null);
  assert.equal(
    promotionRejectionReason({ ...base, maxUses: 5, currentUses: 5 }, '2026-12-10', '2026-12-11'),
    'PROMOTION_EXHAUSTED',
  );
  assert.equal(
    promotionRejectionReason({ ...base, maxUses: null, currentUses: 999 }, '2026-12-10', '2026-12-11'),
    null,
  );
});

test('an impossible discount is refused instead of applied', () => {
  const base = { validFrom: null, validTo: null, maxUses: null, currentUses: 0 };
  assert.equal(
    promotionRejectionReason({ ...base, discountType: 'percent', discountValue: 150 }, '2026-12-10', '2026-12-11'),
    'PROMOTION_DISCOUNT_INVALID',
  );
  assert.equal(
    promotionRejectionReason({ ...base, discountType: 'fixed', discountValue: -5 }, '2026-12-10', '2026-12-11'),
    'PROMOTION_DISCOUNT_INVALID',
  );
  assert.equal(
    promotionRejectionReason({ ...base, discountType: 'fixed', discountValue: 50 }, '2026-12-10', '2026-12-11'),
    null,
  );
});
