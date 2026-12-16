import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';

/**
 * Component tests run on the same runner as the rest of the suite. jsdom supplies the DOM,
 * React Testing Library renders the real component, and fetch is stubbed so nothing leaves
 * the process.
 */
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost/book',
  pretendToBeVisual: true,
});

const globalAny = globalThis as Record<string, unknown>;
const define = (key: string, value: unknown) => {
  Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
};
define('window', dom.window);
define('document', dom.window.document);
define('navigator', dom.window.navigator);
globalAny.HTMLElement = dom.window.HTMLElement;
globalAny.Element = dom.window.Element;
globalAny.Node = dom.window.Node;
globalAny.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
globalAny.requestAnimationFrame = (cb: FrameRequestCallback) => setTimeout(() => cb(Date.now()), 0);
globalAny.cancelAnimationFrame = (id: number) => clearTimeout(id);
globalAny.matchMedia =
  dom.window.matchMedia ??
  ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }));
class NoopObserver {
  observe() {}
  unobserve() {}
  disconnect() {
    return undefined;
  }
  takeRecords() {
    return [];
  }
}
define('IntersectionObserver', NoopObserver);
define('ResizeObserver', NoopObserver);
globalAny.IS_REACT_ACT_ENVIRONMENT = true;

const { render, screen, cleanup } = await import('@testing-library/react');
const { BookingFlowPage } = await import('../../src/apps/website/BookingFlowPage.tsx');

const availability = {
  nights: 2,
  hotelConfig: { minStayNights: 1, maxStayNights: 30, defaultCurrency: 'USD', taxRatePercent: 0, cityTaxPerNight: 0 },
  options: [
    {
      roomTypeId: 1,
      slug: 'deluxe-single-room',
      nameEn: 'Deluxe Single Room',
      nameAr: 'غرفة ديلوكس فردية',
      shortDescEn: 'A quiet single room with a private bath.',
      shortDescAr: 'غرفة فردية هادئة.',
      areaSqm: 25,
      maxGuests: 1,
      maxAdults: 1,
      maxChildren: 0,
      bedConfigEn: '1 single bed',
      bedConfigAr: 'سرير فردي',
      viewType: null,
      totalPhysicalRooms: 2,
      occupiedRooms: 0,
      availableRooms: 2,
      canAccommodateRequest: true,
      restrictionReason: null,
      currency: 'USD',
      pricingConfigured: true,
      nightlyBreakdown: [],
      averageNightlyRate: 39,
      subtotalPerRoom: 78,
      subtotalAllRooms: 78,
      discountAmount: 0,
      taxAmount: 0,
      totalAmount: 78,
    },
  ],
};

const fetchCalls: string[] = [];
globalAny.fetch = async (input: unknown) => {
  const url = String(input);
  fetchCalls.push(url);
  if (url.includes('/api/v1/availability')) {
    return { ok: true, json: async () => availability } as unknown as Response;
  }
  return { ok: true, json: async () => ({}) } as unknown as Response;
};

const searchParams = {
  checkInDate: '2027-03-10',
  checkOutDate: '2027-03-12',
  adults: 1,
  children: 0,
  roomsCount: 1,
};

test('the booking page quotes a room and asks for guest details', async () => {
  render(
    <BookingFlowPage
      locale="en"
      roomsCatalog={[]}
      initialSearch={searchParams}
      mode="book"
    />,
  );

  // Availability is fetched with the dates from the search.
  await screen.findAllByText('Deluxe Single Room', {}, { timeout: 6000 });
  assert.ok(
    fetchCalls.some((url) => url.includes('/api/v1/availability') && url.includes('2027-03-10')),
    'the page must ask the API for availability with the searched dates',
  );

  // The room option and its money are on screen, and the price is one string.
  assert.ok(screen.getAllByText(/Deluxe Single Room/).length >= 1);
  assert.ok(screen.getByText('$78.00'), 'the total for the stay is shown');
  assert.ok(screen.getByText(/39\.00/), 'the nightly rate is shown next to it');

  // Choosing the room reveals the guest form, which is required.
  const chooseButtons = screen.getAllByRole('button', { name: /reserve|book/i });
  chooseButtons[0].click();
  await screen.findAllByLabelText(/full name/i, {}, { timeout: 4000 });
  const fullName = screen.getByLabelText(/full name/i) as HTMLInputElement;
  const email = screen.getByLabelText(/email/i) as HTMLInputElement;
  assert.equal(fullName.required, true);
  assert.equal(email.required, true);
  assert.equal(email.type, 'email');

  // Nothing has been posted just by opening the page.
  assert.equal(
    fetchCalls.some((url) => url.endsWith('/api/v1/bookings')),
    false,
    'opening the booking page must not create a reservation',
  );

  cleanup();
});

test('the reservations screen asks for a cancellation token, not a password or email alone', async () => {
  render(<BookingFlowPage locale="en" roomsCatalog={[]} mode="reservations" />);

  const tokenField = (await screen.findByLabelText(/cancellation token/i, {}, { timeout: 6000 })) as HTMLInputElement;
  assert.equal(tokenField.type, 'text');
  assert.equal(tokenField.value, '');

  cleanup();
});
