import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// ============================================================================
// 1. IAM: Users, Roles, Permissions & Audit Logs
// ============================================================================

export const roles = pgTable('roles', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(), // e.g., super_admin, hotel_owner, general_manager, receptionist, reservation_manager, content_manager, accountant, housekeeping_manager
  nameEn: text('name_en').notNull(),
  nameAr: text('name_ar').notNull(),
  description: text('description'),
  isSystem: boolean('is_system').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const permissions = pgTable('permissions', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(), // e.g., rooms:write, bookings:manage, rates:write, content:publish, reports:read, staff:manage
  module: text('module').notNull(),
  description: text('description').notNull(),
});

export const rolePermissions = pgTable(
  'role_permissions',
  {
    id: serial('id').primaryKey(),
    roleId: integer('role_id')
      .references(() => roles.id, { onDelete: 'cascade' })
      .notNull(),
    permissionId: integer('permission_id')
      .references(() => permissions.id, { onDelete: 'cascade' })
      .notNull(),
  },
  (table) => [uniqueIndex('role_perm_unique_idx').on(table.roleId, table.permissionId)],
);

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(), // Firebase Auth UID
  email: text('email').notNull(),
  fullName: text('full_name'),
  roleId: integer('role_id').references(() => roles.id),
  isActive: boolean('is_active').default(true).notNull(),
  lastLoginAt: timestamp('last_login_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    actorEmail: text('actor_email'),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    ipAddress: text('ip_address'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('audit_entity_idx').on(table.entityType, table.entityId)],
);

// ============================================================================
// 2. Hotel Profile, Settings & Source-of-Truth Registry
// ============================================================================

export const hotels = pgTable('hotels', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  nameEn: text('name_en').notNull(),
  nameAr: text('name_ar').notNull(),
  categoryEn: text('category_en').notNull(),
  categoryAr: text('category_ar').notNull(),
  addressEn: text('address_en').notNull(),
  addressAr: text('address_ar').notNull(),
  cityEn: text('city_en').notNull(),
  cityAr: text('city_ar').notNull(),
  countryEn: text('country_en').notNull(),
  countryAr: text('country_ar').notNull(),
  phonePrimary: text('phone_primary').notNull(),
  phoneSecondary: text('phone_secondary'),
  publicEmail: text('public_email'), // null until owner configures verified email
  checkInTime: text('check_in_time').notNull(),
  checkOutTime: text('check_out_time').notNull(),
  latitude: numeric('latitude', { precision: 9, scale: 6 }),
  longitude: numeric('longitude', { precision: 9, scale: 6 }),
  defaultCurrency: text('default_currency').default('USD').notNull(),
  taxRatePercent: numeric('tax_rate_percent', { precision: 5, scale: 2 }), // null until configured
  cityTaxPerNight: numeric('city_tax_per_night', { precision: 10, scale: 2 }),
  cancellationPolicyEn: text('cancellation_policy_en'),
  cancellationPolicyAr: text('cancellation_policy_ar'),
  minStayNights: integer('min_stay_nights').default(1).notNull(),
  maxStayNights: integer('max_stay_nights').default(30).notNull(),
  directBookingPaymentMode: text('direct_booking_payment_mode').default('pending_confirmation').notNull(), // pending_confirmation | manual_on_arrival | gateway
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const sourceOfTruthRecords = pgTable('source_of_truth_records', {
  id: serial('id').primaryKey(),
  hotelId: integer('hotel_id')
    .references(() => hotels.id, { onDelete: 'cascade' })
    .notNull(),
  fieldKey: text('field_key').notNull().unique(),
  dataCategory: text('data_category').notNull(),
  sourceUrl: text('source_url').notNull(),
  originalValue: text('original_value').notNull(),
  classification: text('classification').notNull(), // verified_business | publicly_referenced | requires_owner_confirmation | dynamic | unknown
  verificationStatus: text('verification_status').notNull(), // verified | referenced | pending_owner | unverified
  safeToPublish: boolean('safe_to_publish').default(false).notNull(),
  lastVerifiedAt: timestamp('last_verified_at').defaultNow().notNull(),
  notes: text('notes'),
});

// ============================================================================
// 3. Room Catalog, Physical Units, Amenities & Facilities
// ============================================================================

export const roomTypes = pgTable('room_types', {
  id: serial('id').primaryKey(),
  hotelId: integer('hotel_id')
    .references(() => hotels.id, { onDelete: 'cascade' })
    .notNull(),
  slug: text('slug').notNull().unique(),
  nameEn: text('name_en').notNull(),
  nameAr: text('name_ar').notNull(),
  shortDescEn: text('short_desc_en').notNull(),
  shortDescAr: text('short_desc_ar').notNull(),
  descriptionEn: text('description_en').notNull(),
  descriptionAr: text('description_ar').notNull(),
  areaSqm: integer('area_sqm').notNull(),
  maxGuests: integer('max_guests').notNull(),
  maxAdults: integer('max_adults').notNull(),
  maxChildren: integer('max_children').default(0).notNull(),
  bedConfigEn: text('bed_config_en').notNull(),
  bedConfigAr: text('bed_config_ar').notNull(),
  viewType: text('view_type'), // balcony | city_view | courtyard | interior
  baseRate: numeric('base_rate', { precision: 12, scale: 2 }), // NULL by default — never fabricate! Owner configures via Admin
  weekendRate: numeric('weekend_rate', { precision: 12, scale: 2 }),
  currency: text('currency').default('USD').notNull(),
  isFeatured: boolean('is_featured').default(false).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  displayOrder: integer('display_order').default(0).notNull(),
  seoTitleEn: text('seo_title_en'),
  seoTitleAr: text('seo_title_ar'),
  seoDescEn: text('seo_desc_en'),
  seoDescAr: text('seo_desc_ar'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const rooms = pgTable(
  'rooms',
  {
    id: serial('id').primaryKey(),
    hotelId: integer('hotel_id')
      .references(() => hotels.id, { onDelete: 'cascade' })
      .notNull(),
    roomTypeId: integer('room_type_id')
      .references(() => roomTypes.id, { onDelete: 'cascade' })
      .notNull(),
    roomNumber: text('room_number').notNull(),
    floor: text('floor').default('4th Floor').notNull(),
    status: text('status').default('available').notNull(), // available | occupied | out_of_service | archived
    housekeepingStatus: text('housekeeping_status').default('clean').notNull(), // clean | dirty | inspecting | maintenance
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('hotel_room_number_idx').on(table.hotelId, table.roomNumber)],
);

export const amenities = pgTable('amenities', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  nameEn: text('name_en').notNull(),
  nameAr: text('name_ar').notNull(),
  iconName: text('icon_name').default('Check').notNull(),
  category: text('category').default('room').notNull(),
});

export const roomTypeAmenities = pgTable(
  'room_type_amenities',
  {
    id: serial('id').primaryKey(),
    roomTypeId: integer('room_type_id')
      .references(() => roomTypes.id, { onDelete: 'cascade' })
      .notNull(),
    amenityId: integer('amenity_id')
      .references(() => amenities.id, { onDelete: 'cascade' })
      .notNull(),
  },
  (table) => [uniqueIndex('room_type_amenity_unique_idx').on(table.roomTypeId, table.amenityId)],
);

export const facilities = pgTable('facilities', {
  id: serial('id').primaryKey(),
  hotelId: integer('hotel_id')
    .references(() => hotels.id, { onDelete: 'cascade' })
    .notNull(),
  slug: text('slug').notNull().unique(),
  nameEn: text('name_en').notNull(),
  nameAr: text('name_ar').notNull(),
  descriptionEn: text('description_en').notNull(),
  descriptionAr: text('description_ar').notNull(),
  iconName: text('icon_name').default('Sparkles').notNull(),
  category: text('category').default('general').notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  displayOrder: integer('display_order').default(0).notNull(),
});

// ============================================================================
// 4. Media Library & Room/Gallery Assignments
// ============================================================================

export const mediaAssets = pgTable('media_assets', {
  id: serial('id').primaryKey(),
  hotelId: integer('hotel_id')
    .references(() => hotels.id, { onDelete: 'cascade' })
    .notNull(),
  fileName: text('file_name').notNull(),
  storagePath: text('storage_path').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  category: text('category').default('general').notNull(), // hero | room | facility | gallery | cairo
  altEn: text('alt_en').notNull(),
  altAr: text('alt_ar').notNull(),
  captionEn: text('caption_en'),
  captionAr: text('caption_ar'),
  licenseStatus: text('license_status').default('owner_authorized').notNull(), // owner_authorized | placeholder | pending_review
  isGalleryVisible: boolean('is_gallery_visible').default(true).notNull(),
  isArchived: boolean('is_archived').default(false).notNull(),
  sortOrder: integer('sort_order').default(0).notNull(),
  uploadedByUserId: integer('uploaded_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const roomImages = pgTable(
  'room_images',
  {
    id: serial('id').primaryKey(),
    roomTypeId: integer('room_type_id')
      .references(() => roomTypes.id, { onDelete: 'cascade' })
      .notNull(),
    mediaAssetId: integer('media_asset_id')
      .references(() => mediaAssets.id, { onDelete: 'cascade' })
      .notNull(),
    isPrimary: boolean('is_primary').default(false).notNull(),
    sortOrder: integer('sort_order').default(0).notNull(),
  },
  (table) => [uniqueIndex('room_image_unique_idx').on(table.roomTypeId, table.mediaAssetId)],
);

// ============================================================================
// 5. Pricing, Daily Rates, Seasonal Rules & Promotions
// ============================================================================

export const ratePlans = pgTable('rate_plans', {
  id: serial('id').primaryKey(),
  hotelId: integer('hotel_id')
    .references(() => hotels.id, { onDelete: 'cascade' })
    .notNull(),
  code: text('code').notNull().unique(),
  nameEn: text('name_en').notNull(),
  nameAr: text('name_ar').notNull(),
  isRefundable: boolean('is_refundable').default(true).notNull(),
  minStayNights: integer('min_stay_nights').default(1).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
});

export const roomRates = pgTable(
  'room_rates',
  {
    id: serial('id').primaryKey(),
    roomTypeId: integer('room_type_id')
      .references(() => roomTypes.id, { onDelete: 'cascade' })
      .notNull(),
    rateDate: date('rate_date').notNull(), // YYYY-MM-DD
    nightlyRate: numeric('nightly_rate', { precision: 12, scale: 2 }),
    inventoryOverride: integer('inventory_override'), // optional cap/adjustment
    minStayNights: integer('min_stay_nights'),
    closedToArrival: boolean('closed_to_arrival').default(false).notNull(),
    isClosed: boolean('is_closed').default(false).notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('room_rate_type_date_idx').on(table.roomTypeId, table.rateDate)],
);

export const pricingRules = pgTable('pricing_rules', {
  id: serial('id').primaryKey(),
  hotelId: integer('hotel_id')
    .references(() => hotels.id, { onDelete: 'cascade' })
    .notNull(),
  nameEn: text('name_en').notNull(),
  nameAr: text('name_ar').notNull(),
  ruleType: text('rule_type').notNull(), // seasonal | weekend | occupancy | length_of_stay
  startDate: date('start_date'),
  endDate: date('end_date'),
  adjustmentType: text('adjustment_type').notNull(), // percent | fixed
  adjustmentValue: numeric('adjustment_value', { precision: 10, scale: 2 }).notNull(),
  minNights: integer('min_nights'),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const promotions = pgTable('promotions', {
  id: serial('id').primaryKey(),
  hotelId: integer('hotel_id')
    .references(() => hotels.id, { onDelete: 'cascade' })
    .notNull(),
  code: text('code').notNull().unique(),
  nameEn: text('name_en').notNull(),
  nameAr: text('name_ar').notNull(),
  discountType: text('discount_type').notNull(), // percent | fixed
  discountValue: numeric('discount_value', { precision: 10, scale: 2 }).notNull(),
  validFrom: date('valid_from'),
  validTo: date('valid_to'),
  maxUses: integer('max_uses'),
  currentUses: integer('current_uses').default(0).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
});

// ============================================================================
// 6. Guests, Bookings, Status History, Payments & Refunds
// ============================================================================

export const guests = pgTable(
  'guests',
  {
    id: serial('id').primaryKey(),
    hotelId: integer('hotel_id')
      .references(() => hotels.id, { onDelete: 'cascade' })
      .notNull(),
    fullName: text('full_name').notNull(),
    email: text('email').notNull(),
    phone: text('phone').notNull(),
    nationality: text('nationality'),
    preferredLocale: text('preferred_locale').default('en').notNull(),
    marketingOptIn: boolean('marketing_opt_in').default(false).notNull(),
    internalNotes: text('internal_notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('hotel_guest_email_idx').on(table.hotelId, table.email)],
);

export const bookings = pgTable(
  'bookings',
  {
    id: serial('id').primaryKey(),
    bookingReference: text('booking_reference').notNull().unique(),
    idempotencyKey: text('idempotency_key').unique(),
    hotelId: integer('hotel_id')
      .references(() => hotels.id, { onDelete: 'cascade' })
      .notNull(),
    guestId: integer('guest_id')
      .references(() => guests.id, { onDelete: 'restrict' })
      .notNull(),
    checkInDate: date('check_in_date').notNull(),
    checkOutDate: date('check_out_date').notNull(),
    nights: integer('nights').notNull(),
    adults: integer('adults').notNull(),
    children: integer('children').default(0).notNull(),
    roomsCount: integer('rooms_count').default(1).notNull(),
    status: text('status').default('pending_confirmation').notNull(), // pending_confirmation | confirmed | checked_in | checked_out | cancelled | no_show | expired
    paymentStatus: text('payment_status').default('unconfigured_pending').notNull(), // unconfigured_pending | awaiting_payment | partially_paid | paid | refunded
    currency: text('currency').default('USD').notNull(),
    subtotalAmount: numeric('subtotal_amount', { precision: 12, scale: 2 }),
    taxAmount: numeric('tax_amount', { precision: 12, scale: 2 }),
    discountAmount: numeric('discount_amount', { precision: 12, scale: 2 }),
    totalAmount: numeric('total_amount', { precision: 12, scale: 2 }),
    pricingSnapshot: jsonb('pricing_snapshot').$type<Record<string, unknown>>(),
    promotionCode: text('promotion_code'),
    specialRequests: text('special_requests'),
    internalNotes: text('internal_notes'),
    sourceChannel: text('source_channel').default('direct_web').notNull(),
    locale: text('locale').default('en').notNull(),
    expiresAt: timestamp('expires_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('booking_dates_idx').on(table.checkInDate, table.checkOutDate),
    index('booking_status_idx').on(table.status),
  ],
);

export const bookingRooms = pgTable(
  'booking_rooms',
  {
    id: serial('id').primaryKey(),
    bookingId: integer('booking_id')
      .references(() => bookings.id, { onDelete: 'cascade' })
      .notNull(),
    roomTypeId: integer('room_type_id')
      .references(() => roomTypes.id, { onDelete: 'restrict' })
      .notNull(),
    assignedRoomId: integer('assigned_room_id').references(() => rooms.id, { onDelete: 'set null' }),
    nightlyRateSnapshot: numeric('nightly_rate_snapshot', { precision: 12, scale: 2 }),
    subtotalSnapshot: numeric('subtotal_snapshot', { precision: 12, scale: 2 }),
    guestsAllocated: integer('guests_allocated').default(1).notNull(),
  },
  (table) => [index('booking_room_booking_idx').on(table.bookingId)],
);

export const bookingStatusHistory = pgTable('booking_status_history', {
  id: serial('id').primaryKey(),
  bookingId: integer('booking_id')
    .references(() => bookings.id, { onDelete: 'cascade' })
    .notNull(),
  fromStatus: text('from_status'),
  toStatus: text('to_status').notNull(),
  changedByUserId: integer('changed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  reason: text('reason'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  bookingId: integer('booking_id')
    .references(() => bookings.id, { onDelete: 'cascade' })
    .notNull(),
  provider: text('provider').default('manual').notNull(),
  providerIntentId: text('provider_intent_id'),
  idempotencyKey: text('idempotency_key').unique(),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  currency: text('currency').default('USD').notNull(),
  status: text('status').default('pending').notNull(), // pending | authorized | captured | failed | refunded
  metadata: jsonb('metadata').$type<Record<string, unknown>>(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const refunds = pgTable('refunds', {
  id: serial('id').primaryKey(),
  paymentId: integer('payment_id')
    .references(() => payments.id, { onDelete: 'cascade' })
    .notNull(),
  bookingId: integer('booking_id')
    .references(() => bookings.id, { onDelete: 'cascade' })
    .notNull(),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  reason: text('reason'),
  status: text('status').default('recorded').notNull(),
  processedByUserId: integer('processed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ============================================================================
// 7. CMS Content Pages, FAQs, Direct Reviews & Contact Messages
// ============================================================================

export const contentPages = pgTable('content_pages', {
  id: serial('id').primaryKey(),
  hotelId: integer('hotel_id')
    .references(() => hotels.id, { onDelete: 'cascade' })
    .notNull(),
  slug: text('slug').notNull().unique(), // home, about, location, experiences, privacy, terms, cancellation
  titleEn: text('title_en').notNull(),
  titleAr: text('title_ar').notNull(),
  subtitleEn: text('subtitle_en'),
  subtitleAr: text('subtitle_ar'),
  bodyEn: text('body_en').notNull(),
  bodyAr: text('body_ar').notNull(),
  sectionsJson: jsonb('sections_json').$type<Record<string, unknown>>(),
  status: text('status').default('published').notNull(), // draft | published
  revision: integer('revision').default(1).notNull(),
  seoTitleEn: text('seo_title_en'),
  seoTitleAr: text('seo_title_ar'),
  seoDescEn: text('seo_desc_en'),
  seoDescAr: text('seo_desc_ar'),
  updatedByUserId: integer('updated_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const faqs = pgTable('faqs', {
  id: serial('id').primaryKey(),
  hotelId: integer('hotel_id')
    .references(() => hotels.id, { onDelete: 'cascade' })
    .notNull(),
  categoryEn: text('category_en').default('General').notNull(),
  categoryAr: text('category_ar').default('عام').notNull(),
  questionEn: text('question_en').notNull(),
  questionAr: text('question_ar').notNull(),
  answerEn: text('answer_en').notNull(),
  answerAr: text('answer_ar').notNull(),
  sortOrder: integer('sort_order').default(0).notNull(),
  isPublished: boolean('is_published').default(true).notNull(),
});

export const reviews = pgTable('reviews', {
  id: serial('id').primaryKey(),
  hotelId: integer('hotel_id')
    .references(() => hotels.id, { onDelete: 'cascade' })
    .notNull(),
  guestName: text('guest_name').notNull(),
  sourceType: text('source_type').default('direct_hotel').notNull(), // direct_hotel | verified_third_party
  rating: integer('rating').notNull(), // 1-5
  commentEn: text('comment_en'),
  commentAr: text('comment_ar'),
  isApproved: boolean('is_approved').default(false).notNull(),
  stayDate: date('stay_date'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const contactMessages = pgTable('contact_messages', {
  id: serial('id').primaryKey(),
  hotelId: integer('hotel_id')
    .references(() => hotels.id, { onDelete: 'cascade' })
    .notNull(),
  fullName: text('full_name').notNull(),
  email: text('email').notNull(),
  phone: text('phone'),
  subject: text('subject').notNull(),
  message: text('message').notNull(),
  locale: text('locale').default('en').notNull(),
  status: text('status').default('new').notNull(), // new | in_progress | resolved
  internalNotes: text('internal_notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
