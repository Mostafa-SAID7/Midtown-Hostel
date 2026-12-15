import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  amenities,
  contentPages,
  facilities,
  faqs,
  hotels,
  mediaAssets,
  permissions,
  rolePermissions,
  roles,
  rooms,
  roomTypeAmenities,
  roomTypes,
  sourceOfTruthRecords,
} from '../../db/schema.ts';
import { syncRealSiteContent } from './siteContentSync.ts';

let seedPromise: Promise<void> | null = null;

export async function ensureDatabaseSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runIdempotentSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

async function runIdempotentSeed(): Promise<void> {
  const existingHotels = await db
    .select({ id: hotels.id, latitude: hotels.latitude })
    .from(hotels)
    .limit(1);
  if (existingHotels.length > 0) {
    const existingMedia = await db
      .select({ id: mediaAssets.id })
      .from(mediaAssets)
      .where(eq(mediaAssets.hotelId, existingHotels[0].id))
      .limit(1);
    if (existingMedia.length === 0 || existingHotels[0].latitude !== '30.047430') {
      await syncRealSiteContent(existingHotels[0].id);
    }
    return;
  }

  // 1. Seed Roles & Permissions
  const permissionList = [
    { code: 'dashboard:read', module: 'dashboard', description: 'View operational KPIs and front desk overview' },
    { code: 'rooms:read', module: 'rooms', description: 'View room types and physical rooms' },
    { code: 'rooms:write', module: 'rooms', description: 'Create/edit room types, units, and housekeeping status' },
    { code: 'bookings:read', module: 'bookings', description: 'View reservations, arrivals, and departures' },
    { code: 'bookings:manage', module: 'bookings', description: 'Confirm, check-in, check-out, assign rooms, cancel bookings' },
    { code: 'rates:read', module: 'rates', description: 'View room rates, rules, and promotions' },
    { code: 'rates:write', module: 'rates', description: 'Configure nightly rates, seasonal rules, and availability closures' },
    { code: 'guests:read', module: 'guests', description: 'View guest directory and stay history' },
    { code: 'guests:write', module: 'guests', description: 'Update guest notes and communication preferences' },
    { code: 'content:read', module: 'content', description: 'View CMS pages, FAQs, facilities, and reviews' },
    { code: 'content:write', module: 'content', description: 'Edit and publish multilingual CMS pages, FAQs, and facilities' },
    { code: 'media:write', module: 'media', description: 'Upload and manage authorized hotel media assets' },
    { code: 'reports:read', module: 'reports', description: 'View financial and operational reports and export CSV' },
    { code: 'staff:manage', module: 'staff', description: 'Manage staff users, roles, and permissions' },
    { code: 'settings:write', module: 'settings', description: 'Update hotel policies, taxes, and source-of-truth records' },
  ];

  const insertedPermissions = await db
    .insert(permissions)
    .values(permissionList)
    .onConflictDoNothing()
    .returning();

  const allPermissions =
    insertedPermissions.length > 0 ? insertedPermissions : await db.select().from(permissions);
  const permByCode = new Map(allPermissions.map((p) => [p.code, p.id]));

  const roleDefs = [
    {
      slug: 'super_admin',
      nameEn: 'Super Admin',
      nameAr: 'مدير النظام الأعلى',
      description: 'Full unrestricted system access including RBAC and hotel settings',
      perms: permissionList.map((p) => p.code),
    },
    {
      slug: 'hotel_owner',
      nameEn: 'Hotel Owner',
      nameAr: 'مالك الفندق',
      description: 'Full hotel operations, pricing, finance, and staff control',
      perms: permissionList.map((p) => p.code),
    },
    {
      slug: 'general_manager',
      nameEn: 'General Manager',
      nameAr: 'المدير العام',
      description: 'Oversees bookings, rates, rooms, guests, reports, and content',
      perms: [
        'dashboard:read', 'rooms:read', 'rooms:write', 'bookings:read', 'bookings:manage',
        'rates:read', 'rates:write', 'guests:read', 'guests:write', 'content:read',
        'content:write', 'media:write', 'reports:read', 'settings:write',
      ],
    },
    {
      slug: 'receptionist',
      nameEn: 'Receptionist',
      nameAr: 'موظف استقبال',
      description: 'Front desk arrivals, departures, room assignments, and guest check-in/out',
      perms: ['dashboard:read', 'rooms:read', 'rooms:write', 'bookings:read', 'bookings:manage', 'guests:read'],
    },
    {
      slug: 'reservation_manager',
      nameEn: 'Reservation Manager',
      nameAr: 'مدير الحجوزات',
      description: 'Manages availability, rates, booking confirmations, and guest requests',
      perms: ['dashboard:read', 'rooms:read', 'bookings:read', 'bookings:manage', 'rates:read', 'rates:write', 'guests:read', 'guests:write', 'reports:read'],
    },
    {
      slug: 'content_manager',
      nameEn: 'Content Manager',
      nameAr: 'مدير المحتوى',
      description: 'Manages multilingual pages, FAQs, facilities, gallery, and media uploads',
      perms: ['dashboard:read', 'rooms:read', 'content:read', 'content:write', 'media:write'],
    },
    {
      slug: 'accountant',
      nameEn: 'Accountant',
      nameAr: 'محاسب',
      description: 'Reviews financial reports, rates, and reservation revenue records',
      perms: ['dashboard:read', 'bookings:read', 'rates:read', 'reports:read'],
    },
    {
      slug: 'housekeeping_manager',
      nameEn: 'Housekeeping Manager',
      nameAr: 'مدير التدبير المنزلي',
      description: 'Manages physical room readiness, cleaning, and maintenance statuses',
      perms: ['dashboard:read', 'rooms:read', 'rooms:write', 'bookings:read'],
    },
  ];

  for (const r of roleDefs) {
    const [roleRow] = await db
      .insert(roles)
      .values({
        slug: r.slug,
        nameEn: r.nameEn,
        nameAr: r.nameAr,
        description: r.description,
        isSystem: true,
      })
      .onConflictDoNothing()
      .returning();

    const targetRole =
      roleRow ?? (await db.select().from(roles).where(eq(roles.slug, r.slug)).limit(1))[0];
    if (targetRole) {
      for (const code of r.perms) {
        const permId = permByCode.get(code);
        if (permId) {
          await db
            .insert(rolePermissions)
            .values({ roleId: targetRole.id, permissionId: permId })
            .onConflictDoNothing();
        }
      }
    }
  }

  // 2. Seed Hotel Record (Real verified/referenced info; unverified commercial fields kept null)
  const [hotel] = await db
    .insert(hotels)
    .values({
      slug: 'new-midtown-cairo',
      nameEn: 'New Midtown',
      nameAr: 'نيو ميدتاون',
      categoryEn: 'Hostel / Hotel Accommodation',
      categoryAr: 'نُزل / إقامة فندقية',
      addressEn: '8 Gawad Housny, 4th Floor, Downtown Cairo, Egypt',
      addressAr: '٨ شارع جواد حسني، الطابق الرابع، وسط البلد، القاهرة، مصر',
      cityEn: 'Cairo',
      cityAr: 'القاهرة',
      countryEn: 'Egypt',
      countryAr: 'مصر',
      phonePrimary: '+20 2 23900304',
      phoneSecondary: '+20 10 17092217',
      publicEmail: null, // Never fabricate email — owner configures in Admin
      checkInTime: '15:00',
      checkOutTime: '11:00',
      latitude: '30.047430',
      longitude: '31.242950',
      defaultCurrency: 'USD',
      taxRatePercent: null, // Never fabricate taxes — owner configures in Admin
      cityTaxPerNight: null,
      cancellationPolicyEn: null, // Owner configures verified cancellation policy in Admin
      cancellationPolicyAr: null,
      minStayNights: 1,
      maxStayNights: 30,
      directBookingPaymentMode: 'pending_confirmation',
    })
    .returning();

  // 3. Seed Source-of-Truth Registry
  await db.insert(sourceOfTruthRecords).values([
    {
      hotelId: hotel.id,
      fieldKey: 'hotel_name',
      dataCategory: 'Business Identity',
      sourceUrl: 'https://www.newmidtowncairo.com/',
      originalValue: 'New Midtown',
      classification: 'publicly_referenced',
      verificationStatus: 'referenced',
      safeToPublish: true,
      notes: 'Reference website identifies itself as non-official; confirm official branding with owner.',
    },
    {
      hotelId: hotel.id,
      fieldKey: 'address',
      dataCategory: 'Location',
      sourceUrl: 'https://www.newmidtowncairo.com/contact',
      originalValue: '8 Gawad Housny, 4th Floor, Cairo, Egypt',
      classification: 'verified_business',
      verificationStatus: 'verified',
      safeToPublish: true,
      notes: 'Cross-referenced across Contact and Booking listings.',
    },
    {
      hotelId: hotel.id,
      fieldKey: 'phones',
      dataCategory: 'Contact',
      sourceUrl: 'https://www.newmidtowncairo.com/contact',
      originalValue: '+20 2 23900304 / +20 10 17092217',
      classification: 'verified_business',
      verificationStatus: 'verified',
      safeToPublish: true,
      notes: 'Landline and mobile reception numbers from Contact reference.',
    },
    {
      hotelId: hotel.id,
      fieldKey: 'check_in_out',
      dataCategory: 'Operations',
      sourceUrl: 'https://www.booking.com/hotel/eg/newmidtown.html',
      originalValue: 'Check-in 15:00 / Check-out 11:00',
      classification: 'publicly_referenced',
      verificationStatus: 'referenced',
      safeToPublish: true,
      notes: 'Editable via Hotel Settings in Admin Dashboard.',
    },
    {
      hotelId: hotel.id,
      fieldKey: 'room_catalog_specs',
      dataCategory: 'Room Catalog',
      sourceUrl: 'https://www.newmidtowncairo.com/accommodation-cairo-egypt',
      originalValue: '8 room types (25 m² to 36 m², 1 to 4 guests)',
      classification: 'publicly_referenced',
      verificationStatus: 'referenced',
      safeToPublish: true,
      notes: 'All room dimensions, bed configurations, and active units are editable in Admin.',
    },
    {
      hotelId: hotel.id,
      fieldKey: 'room_rates_and_taxes',
      dataCategory: 'Pricing & Taxes',
      sourceUrl: 'N/A — Dynamic Business Data',
      originalValue: 'Not published (requires owner configuration)',
      classification: 'requires_owner_confirmation',
      verificationStatus: 'pending_owner',
      safeToPublish: false,
      notes: 'Never fabricated. Configure nightly rates and tax rules in Admin > Rates & Inventory.',
    },
    {
      hotelId: hotel.id,
      fieldKey: 'cancellation_policy',
      dataCategory: 'Policies',
      sourceUrl: 'N/A — Owner Policy Required',
      originalValue: 'Pending hotel owner confirmation',
      classification: 'requires_owner_confirmation',
      verificationStatus: 'pending_owner',
      safeToPublish: false,
      notes: 'Configure official cancellation terms in Admin > Settings & Content.',
    },
    {
      hotelId: hotel.id,
      fieldKey: 'photography_rights',
      dataCategory: 'Media Assets',
      sourceUrl: 'https://www.newmidtowncairo.com/',
      originalValue: 'Third-party reference imagery not auto-republished',
      classification: 'requires_owner_confirmation',
      verificationStatus: 'pending_owner',
      safeToPublish: false,
      notes: 'Upload authorized property photos via Admin > Media Library.',
    },
  ]);

  // 4. Seed Amenities
  const amenityDefs = [
    { slug: 'air-conditioning', nameEn: 'Air Conditioning', nameAr: 'تكييف هواء', iconName: 'Wind' },
    { slug: 'minibar', nameEn: 'Minibar', nameAr: 'ميني بار', iconName: 'Wine' },
    { slug: 'private-bathroom', nameEn: 'Private Bathroom', nameAr: 'حمام خاص', iconName: 'Bath' },
    { slug: 'balcony', nameEn: 'Private Balcony', nameAr: 'شرفة خاصة', iconName: 'Sun' },
    { slug: 'television', nameEn: 'Television', nameAr: 'تلفزيون', iconName: 'Tv' },
    { slug: 'city-view', nameEn: 'Cairo City View', nameAr: 'إطلالة على مدينة القاهرة', iconName: 'Building2' },
    { slug: 'free-wifi', nameEn: 'Free Wi-Fi', nameAr: 'واي فاي مجاني', iconName: 'Wifi' },
    { slug: 'soundproofing', nameEn: 'Quiet Double-Glazed Windows', nameAr: 'نوافذ هادئة عازلة للصوت', iconName: 'ShieldCheck' },
  ];
  const insertedAmenities = await db.insert(amenities).values(amenityDefs).returning();
  const amenityBySlug = new Map(insertedAmenities.map((a) => [a.slug, a.id]));

  // 5. Seed Exact 8 Room Types from Reference + Physical Rooms
  const roomTypeDefs = [
    {
      slug: 'deluxe-single-room',
      nameEn: 'Deluxe Single Room',
      nameAr: 'غرفة ديلوكس فردية',
      shortDescEn: 'Spacious 25 m² private single sanctuary designed for solo travelers in Downtown Cairo.',
      shortDescAr: 'غرفة فردية خاصة بمساحة ٢٥ م² مصممة للمسافر الفردي في قلب وسط البلد بالقاهرة.',
      descriptionEn:
        'Configured for solo stays in Downtown Cairo, the Deluxe Single Room spans 25 m² with air conditioning, private bathroom, minibar, television, and complimentary Wi-Fi.',
      descriptionAr:
        'مجهزة لإقامة فردية مريحة في وسط القاهرة، تمتد الغرفة الديلوكس الفردية على مساحة ٢٥ م² مع تكييف هواء وحمام خاص وميني بار وتلفزيون وواي فاي مجاني.',
      areaSqm: 25,
      maxGuests: 1,
      maxAdults: 1,
      maxChildren: 0,
      bedConfigEn: '1 Single / Queen Bed (editable in Admin)',
      bedConfigAr: 'سرير فردي / كوين واحد (قابل للتعديل من الإدارة)',
      viewType: 'courtyard',
      isFeatured: true,
      displayOrder: 1,
      amenitySlugs: ['air-conditioning', 'minibar', 'private-bathroom', 'television', 'free-wifi'],
      roomNumbers: ['401', '402'],
    },
    {
      slug: 'deluxe-double-room-balcony',
      nameEn: 'Deluxe Double Room with Balcony',
      nameAr: 'غرفة ديلوكس مزدوجة بشرفة',
      shortDescEn: 'Generous 33 m² accommodation with private balcony overlooking Gawad Housny.',
      shortDescAr: 'غرفة واسعة بمساحة ٣٣ م² مع شرفة خاصة تطل على حي وسط البلد.',
      descriptionEn:
        'At 33 m², the Deluxe Double Room with Balcony offers a private outdoor balcony, air conditioning, private bathroom, minibar, and television for up to two guests.',
      descriptionAr:
        'بمساحة ٣٣ م²، توفر الغرفة الديلوكس المزدوجة شرفة خاصة وتكييف هواء وحمامًا خاصًا وميني بار وتلفزيونًا لما يصل إلى ضيفين.',
      areaSqm: 33,
      maxGuests: 2,
      maxAdults: 2,
      maxChildren: 1,
      bedConfigEn: '1 Double Bed',
      bedConfigAr: 'سرير مزدوج واحد',
      viewType: 'balcony',
      isFeatured: true,
      displayOrder: 2,
      amenitySlugs: ['air-conditioning', 'minibar', 'private-bathroom', 'balcony', 'television', 'free-wifi'],
      roomNumbers: ['403', '404'],
    },
    {
      slug: 'triple-room-balcony',
      nameEn: 'Triple Room with Balcony',
      nameAr: 'غرفة ثلاثية بشرفة',
      shortDescEn: 'Expansive 36 m² layout with balcony, accommodating up to three guests.',
      shortDescAr: 'غرفة رحبة بمساحة ٣٦ م² مع شرفة، تستوعب حتى ثلاثة ضيوف.',
      descriptionEn:
        'Our largest 36 m² room category features a private balcony, climate control, minibar, private en-suite bathroom, and television for small groups or families.',
      descriptionAr:
        'أكبر فئات الغرف بمساحة ٣٦ م²، وتتميز بشرفة خاصة وتكييف هواء وميني بار وحمام خاص وتلفزيون للمجموعات الصغيرة أو العائلات.',
      areaSqm: 36,
      maxGuests: 3,
      maxAdults: 3,
      maxChildren: 2,
      bedConfigEn: '3 Single Beds or 1 Double + 1 Single',
      bedConfigAr: '٣ أسرّة فردية أو سرير مزدوج + سرير فردي',
      viewType: 'balcony',
      isFeatured: true,
      displayOrder: 3,
      amenitySlugs: ['air-conditioning', 'minibar', 'private-bathroom', 'balcony', 'television', 'free-wifi'],
      roomNumbers: ['405', '406'],
    },
    {
      slug: 'luxury-quadruple-room',
      nameEn: 'Luxury Quadruple Room',
      nameAr: 'غرفة رباعية فاخرة',
      shortDescEn: '35 m² family and group suite accommodating up to four guests comfortably.',
      shortDescAr: 'جناح عائلي ومجموعات بمساحة ٣٥ م² يستوعب حتى أربعة ضيوف براحة تامة.',
      descriptionEn:
        'Designed for families and traveling companions, the 35 m² Luxury Quadruple Room pairs generous floor space with private bathroom, air conditioning, minibar, and TV.',
      descriptionAr:
        'مصممة للعائلات ومجموعات السفر، تجمع الغرفة الرباعية الفاخرة بمساحة ٣٥ م² بين المساحة الرحبة والحمام الخاص والتكييف والميني بار والتلفزيون.',
      areaSqm: 35,
      maxGuests: 4,
      maxAdults: 4,
      maxChildren: 3,
      bedConfigEn: '4 Guests Configuration (2 Doubles or 4 Singles)',
      bedConfigAr: 'تجهيز لأربعة ضيوف (سريران مزدوجان أو ٤ أسرّة فردية)',
      viewType: 'city_view',
      isFeatured: true,
      displayOrder: 4,
      amenitySlugs: ['air-conditioning', 'minibar', 'private-bathroom', 'television', 'free-wifi', 'city-view'],
      roomNumbers: ['407', '408'],
    },
    {
      slug: 'budget-single-room',
      nameEn: 'Budget Single Room',
      nameAr: 'غرفة اقتصادية فردية',
      shortDescEn: 'Practical 25 m² private single room with essential Downtown Cairo comforts.',
      shortDescAr: 'غرفة فردية عملية بمساحة ٢٥ م² مع التجهيزات الأساسية للإقامة في وسط البلد.',
      descriptionEn:
        'Offering a full 25 m² footprint for one guest, the Budget Single Room includes air conditioning, private bathroom, television, and high-speed Wi-Fi.',
      descriptionAr:
        'تمنح الغرفة الاقتصادية الفردية مساحة كاملة تبلغ ٢٥ م² لضيف واحد مع تكييف هواء وحمام خاص وتلفزيون وواي فاي مجاني.',
      areaSqm: 25,
      maxGuests: 1,
      maxAdults: 1,
      maxChildren: 0,
      bedConfigEn: '1 Single Bed',
      bedConfigAr: 'سرير فردي واحد',
      viewType: 'interior',
      isFeatured: false,
      displayOrder: 5,
      amenitySlugs: ['air-conditioning', 'private-bathroom', 'television', 'free-wifi'],
      roomNumbers: ['409', '410'],
    },
    {
      slug: 'triple-room-city-view',
      nameEn: 'Triple Room with City View',
      nameAr: 'غرفة ثلاثية بإطلالة على المدينة',
      shortDescEn: '30 m² triple accommodation framing the historic boulevards of Downtown Cairo.',
      shortDescAr: 'غرفة ثلاثية بمساحة ٣٠ م² تطل على شوارع وسط القاهرة التاريخية.',
      descriptionEn:
        'Accommodating up to three guests across 30 m², this room brings natural light and Cairo streetscape views together with air conditioning, minibar, TV, and private bath.',
      descriptionAr:
        'تستوعب حتى ثلاثة ضيوف على مساحة ٣٠ م²، وتجمع بين الإضاءة الطبيعية وإطلالة المدينة مع التكييف والميني بار والتلفزيون والحمام الخاص.',
      areaSqm: 30,
      maxGuests: 3,
      maxAdults: 3,
      maxChildren: 2,
      bedConfigEn: '3 Single Beds',
      bedConfigAr: '٣ أسرّة فردية',
      viewType: 'city_view',
      isFeatured: false,
      displayOrder: 6,
      amenitySlugs: ['air-conditioning', 'minibar', 'private-bathroom', 'city-view', 'television', 'free-wifi'],
      roomNumbers: ['411', '412'],
    },
    {
      slug: 'twin-room-city-view',
      nameEn: 'Twin Room with City View',
      nameAr: 'غرفة توأم بإطلالة على المدينة',
      shortDescEn: '30 m² twin-bed accommodation with sweeping views over Cairo.',
      shortDescAr: 'غرفة بسريرين منفصلين بمساحة ٣٠ م² مع إطلالة على وسط القاهرة.',
      descriptionEn:
        'Well suited for friends or colleagues, the 30 m² Twin Room with City View provides two separate beds, city outlook, air conditioning, minibar, TV, and private bathroom.',
      descriptionAr:
        'مناسبة للأصدقاء أو زملاء السفر، توفر الغرفة التوأم بمساحة ٣٠ م² سريرين منفصلين وإطلالة على المدينة وتكييف هواء وميني بار وتلفزيون وحمام خاص.',
      areaSqm: 30,
      maxGuests: 2,
      maxAdults: 2,
      maxChildren: 1,
      bedConfigEn: '2 Twin / Single Beds',
      bedConfigAr: 'سريران توأم منفصلان',
      viewType: 'city_view',
      isFeatured: false,
      displayOrder: 7,
      amenitySlugs: ['air-conditioning', 'minibar', 'private-bathroom', 'city-view', 'television', 'free-wifi'],
      roomNumbers: ['413', '414'],
    },
    {
      slug: 'twin-room-balcony',
      nameEn: 'Twin Room with Balcony',
      nameAr: 'غرفة توأم بشرفة',
      shortDescEn: '30 m² twin-bedded room opening onto a private fresh-air balcony.',
      shortDescAr: 'غرفة بسريرين منفصلين بمساحة ٣٠ م² تفتح على شرفة خاصة.',
      descriptionEn:
        'Featuring two twin beds across 30 m² and a private balcony, this room offers air conditioning, minibar, private bathroom, television, and complimentary Wi-Fi.',
      descriptionAr:
        'تضم سريرين منفصلين على مساحة ٣٠ م² مع شرفة خاصة، وتوفر تكييف هواء وميني بار وحمامًا خاصًا وتلفزيونًا وواي فاي مجاني.',
      areaSqm: 30,
      maxGuests: 2,
      maxAdults: 2,
      maxChildren: 1,
      bedConfigEn: '2 Twin / Single Beds',
      bedConfigAr: 'سريران توأم منفصلان',
      viewType: 'balcony',
      isFeatured: false,
      displayOrder: 8,
      amenitySlugs: ['air-conditioning', 'minibar', 'private-bathroom', 'balcony', 'television', 'free-wifi'],
      roomNumbers: ['415', '416'],
    },
  ];

  for (const rt of roomTypeDefs) {
    const [insertedRt] = await db
      .insert(roomTypes)
      .values({
        hotelId: hotel.id,
        slug: rt.slug,
        nameEn: rt.nameEn,
        nameAr: rt.nameAr,
        shortDescEn: rt.shortDescEn,
        shortDescAr: rt.shortDescAr,
        descriptionEn: rt.descriptionEn,
        descriptionAr: rt.descriptionAr,
        areaSqm: rt.areaSqm,
        maxGuests: rt.maxGuests,
        maxAdults: rt.maxAdults,
        maxChildren: rt.maxChildren,
        bedConfigEn: rt.bedConfigEn,
        bedConfigAr: rt.bedConfigAr,
        viewType: rt.viewType,
        baseRate: null, // Intentionally unconfigured until hotel owner sets verified rates
        weekendRate: null,
        currency: 'USD',
        isFeatured: rt.isFeatured,
        isActive: true,
        displayOrder: rt.displayOrder,
      })
      .returning();

    for (const aSlug of rt.amenitySlugs) {
      const aId = amenityBySlug.get(aSlug);
      if (aId) {
        await db
          .insert(roomTypeAmenities)
          .values({ roomTypeId: insertedRt.id, amenityId: aId })
          .onConflictDoNothing();
      }
    }

    for (const num of rt.roomNumbers) {
      await db
        .insert(rooms)
        .values({
          hotelId: hotel.id,
          roomTypeId: insertedRt.id,
          roomNumber: num,
          floor: '4th Floor',
          status: 'available',
          housekeepingStatus: 'clean',
        })
        .onConflictDoNothing();
    }
  }

  // 6. Seed 12 Referenced Hotel Facilities
  const facilityDefs = [
    { slug: 'free-wifi', nameEn: 'Free Wi-Fi', nameAr: 'واي فاي مجاني', descriptionEn: 'Complimentary wireless internet across guest rooms and common spaces.', descriptionAr: 'إنترنت لاسلكي مجاني في جميع الغرف والمناطق المشتركة.', iconName: 'Wifi', category: 'connectivity', displayOrder: 1 },
    { slug: 'restaurant', nameEn: 'Restaurant', nameAr: 'مطعم', descriptionEn: 'On-site dining offering local Egyptian and international selections.', descriptionAr: 'خدمة طعام داخل المكان تقدم مأكولات مصرية وعالمية.', iconName: 'UtensilsCrossed', category: 'dining', displayOrder: 2 },
    { slug: 'coffee-shop', nameEn: 'Coffee Shop', nameAr: 'مقهى', descriptionEn: 'Warm café corner for espresso, Egyptian tea, and light refreshments.', descriptionAr: 'ركن مقهى دافئ للقهوة والشاي المصري والمشروبات الخفيفة.', iconName: 'Coffee', category: 'dining', displayOrder: 3 },
    { slug: 'room-service', nameEn: 'Room Service', nameAr: 'خدمة الغرف', descriptionEn: 'In-room dining and guest assistance delivered directly to your door.', descriptionAr: 'توصيل الطلبات والضيافة مباشرة إلى غرفتك.', iconName: 'BellRing', category: 'service', displayOrder: 4 },
    { slug: '24-hour-front-desk', nameEn: '24-Hour Front Desk', nameAr: 'استقبال على مدار ٢٤ ساعة', descriptionEn: 'Round-the-clock reception team for late arrivals and local guidance.', descriptionAr: 'فريق استقبال متاح على مدار الساعة لتسجيل الوصول المتأخر والإرشاد.', iconName: 'Clock', category: 'service', displayOrder: 5 },
    { slug: 'airport-shuttle', nameEn: 'Airport Shuttle', nameAr: 'نقل من وإلى المطار', descriptionEn: 'Coordinated Cairo International Airport transfers available upon request.', descriptionAr: 'تنظيم خدمة التوصيل من وإلى مطار القاهرة الدولي عند الطلب.', iconName: 'Plane', category: 'transport', displayOrder: 6 },
    { slug: 'terrace', nameEn: 'Terrace', nameAr: 'تراس', descriptionEn: 'Open-air terrace overlooking Downtown Cairo rooftops and street life.', descriptionAr: 'تراس مفتوح يطل على أفق وسط القاهرة وأجوائها.', iconName: 'Sun', category: 'spaces', displayOrder: 7 },
    { slug: 'family-rooms', nameEn: 'Family Rooms', nameAr: 'غرف عائلية', descriptionEn: 'Spacious triple and quadruple configurations suitable for families.', descriptionAr: 'غرف ثلاثية ورباعية واسعة مناسبة للعائلات.', iconName: 'Users', category: 'accommodation', displayOrder: 8 },
    { slug: 'luggage-storage', nameEn: 'Luggage Storage', nameAr: 'تخزين الأمتعة', descriptionEn: 'Secure bag holding before check-in (15:00) and after check-out (11:00).', descriptionAr: 'حفظ آمن للأمتعة قبل تسجيل الوصول (١٥:٠٠) وبعد المغادرة (١١:٠٠).', iconName: 'Briefcase', category: 'service', displayOrder: 9 },
    { slug: 'non-smoking-rooms', nameEn: 'Non-Smoking Rooms', nameAr: 'غرف لغير المدخنين', descriptionEn: 'Dedicated smoke-free guest accommodations for fresh air comfort.', descriptionAr: 'غرف مخصصة لغير المدخنين لضمان راحة الهواء النقي.', iconName: 'Ban', category: 'accommodation', displayOrder: 10 },
    { slug: 'shared-kitchen', nameEn: 'Shared Kitchen', nameAr: 'مطبخ مشترك', descriptionEn: 'Accessible shared kitchenette facilities for long-stay and hostel travelers.', descriptionAr: 'مطبخ مشترك متاح للضيوف لإعداد الوجبات والمشروبات.', iconName: 'ChefHat', category: 'spaces', displayOrder: 11 },
    { slug: 'parking', nameEn: 'Parking', nameAr: 'موقف سيارات', descriptionEn: 'Parking arrangements coordinated with the 24-hour front desk.', descriptionAr: 'ترتيبات انتظار السيارات بالتنسيق مع مكتب الاستقبال.', iconName: 'Car', category: 'transport', displayOrder: 12 },
  ];
  await db.insert(facilities).values(facilityDefs.map((f) => ({ ...f, hotelId: hotel.id })));

  // 7. Seed Multilingual CMS Content Pages
  await db.insert(contentPages).values([
    {
      hotelId: hotel.id,
      slug: 'home',
      titleEn: 'New Midtown Cairo',
      titleAr: 'نيو ميدتاون القاهرة',
      subtitleEn: '8 Gawad Housny, 4th Floor — Downtown Cairo',
      subtitleAr: '٨ شارع جواد حسني، الطابق الرابع — وسط البلد، القاهرة',
      bodyEn:
        'Positioned on the fourth floor of 8 Gawad Housny in the historic heart of Downtown Cairo, New Midtown blends accessible boutique hostel warmth with private en-suite accommodations from 25 m² to 36 m².',
      bodyAr:
        'يقع نيو ميدتاون في الطابق الرابع من ٨ شارع جواد حسني في قلب وسط البلد التاريخي بالقاهرة، ليجمع بين دفء الضيافة المصرية الأصيلة وغرف الإقامة الخاصة بمساحات تتراوح بين ٢٥ م² و٣٦ م².',
      status: 'published',
    },
    {
      hotelId: hotel.id,
      slug: 'about',
      titleEn: 'About New Midtown',
      titleAr: 'عن نيو ميدتاون',
      subtitleEn: 'Downtown Cairo hospitality on Gawad Housny Street',
      subtitleAr: 'ضيافة وسط القاهرة في شارع جواد حسني',
      bodyEn:
        'New Midtown provides 8 distinct room categories spanning single, twin, double, triple, and quadruple accommodations. Located on the 4th floor at 8 Gawad Housny, our 24-hour front desk welcomes travelers arriving throughout the day and night.',
      bodyAr:
        'يوفر نيو ميدتاون ٨ فئات متنوعة من الغرف تشمل الفردية والتوأم والمزدوجة والثلاثية والرباعية. يقع في الطابق الرابع بـ ٨ شارع جواد حسني، ويستقبل مكتب الاستقبال المسافرين على مدار ٢٤ ساعة.',
      status: 'published',
    },
    {
      hotelId: hotel.id,
      slug: 'location',
      titleEn: 'Location & Downtown Cairo',
      titleAr: 'الموقع ووسط البلد',
      subtitleEn: '8 Gawad Housny, 4th Floor, Cairo, Egypt',
      subtitleAr: '٨ شارع جواد حسني، الطابق الرابع، القاهرة، مصر',
      bodyEn:
        'Located in Downtown Cairo at 8 Gawad Housny, New Midtown places guests within Cairo’s architectural Khedivial district. Contact our 24-hour desk on +20 2 23900304 or +20 10 17092217 for arrival directions and airport shuttle coordination.',
      bodyAr:
        'يقع نيو ميدتاون في وسط القاهرة بـ ٨ شارع جواد حسني في قلب القاهرة الخديوية. تواصل مع مكتب الاستقبال على مدار الساعة عبر +20 2 23900304 أو +20 10 17092217 للحصول على إرشادات الوصول أو تنسيق نقل المطار.',
      status: 'published',
    },
    {
      hotelId: hotel.id,
      slug: 'experiences',
      titleEn: 'Experiences in Cairo',
      titleAr: 'تجارب القاهرة',
      subtitleEn: 'Curated local guidance from our 24-hour reception',
      subtitleAr: 'إرشادات محلية من فريق الاستقبال على مدار الساعة',
      bodyEn:
        'From morning coffee on the terrace to exploring Downtown Cairo’s cafes, galleries, and Nile walks, our front desk assists guests with airport transfers, luggage storage, and local orientation.',
      bodyAr:
        'من قهوة الصباح على التراس إلى استكشاف مقاهي وسط البلد والمعارض الفنية وممشى النيل، يساعدكم فريق الاستقبال في تنظيم الانتقالات وحفظ الأمتعة والتعرف على المدينة.',
      status: 'published',
    },
    {
      hotelId: hotel.id,
      slug: 'privacy',
      titleEn: 'Privacy Policy',
      titleAr: 'سياسة الخصوصية',
      subtitleEn: 'Guest data protection & reservation records',
      subtitleAr: 'حماية بيانات الضيوف وسجلات الحجز',
      bodyEn:
        'Guest contact details collected during reservation requests are used solely to manage room availability, arrival coordination, and stay communication. No raw payment card details are stored on this platform.',
      bodyAr:
        'تُستخدم بيانات التواصل المقدمة أثناء طلب الحجز لإدارة توافر الغرف وتنسيق الوصول والتواصل بشأن الإقامة فقط. لا يتم تخزين أي بيانات بطاقات بنكية على هذه المنصة.',
      status: 'published',
    },
    {
      hotelId: hotel.id,
      slug: 'terms',
      titleEn: 'Terms & Conditions',
      titleAr: 'الشروط والأحكام',
      subtitleEn: 'Standard stay guidelines & check-in schedule',
      subtitleAr: 'إرشادات الإقامة ومواعيد تسجيل الوصول والمغادرة',
      bodyEn:
        'Standard check-in begins at 15:00 and check-out is at 11:00. Where online payment gateways or official nightly rates are pending owner confirmation, reservations are recorded as confirmed requests subject to front-desk verification.',
      bodyAr:
        'يبدأ تسجيل الوصول الساعة ١٥:٠٠ وتسجيل المغادرة الساعة ١١:٠٠. في حال عدم تفعيل بوابة الدفع أو الأسعار المعلنة بعد، تُسجَّل الحجوزات كطلبات إقامة خاضعة لتأكيد مكتب الاستقبال.',
      status: 'published',
    },
    {
      hotelId: hotel.id,
      slug: 'cancellation',
      titleEn: 'Cancellation Policy',
      titleAr: 'سياسة الإلغاء',
      subtitleEn: 'Managed dynamically by hotel administration',
      subtitleAr: 'تُدار السياسة من قبل إدارة الفندق',
      bodyEn:
        'Official cancellation fee windows and refundable rate terms are configured directly by New Midtown management in the Administration Dashboard. Guests may cancel pending reservation requests online using their booking reference and email.',
      bodyAr:
        'تُحدد شروط الإلغاء ومواعيد الاسترداد من قِبل إدارة نيو ميدتاون عبر لوحة التحكم. يمكن للضيوف إلغاء طلبات الحجز المعلقة باستخدام رقم المرجع والبريد الإلكتروني.',
      status: 'published',
    },
  ]);

  // 8. Seed FAQs
  await db.insert(faqs).values([
    {
      hotelId: hotel.id,
      categoryEn: 'Check-in & Check-out',
      categoryAr: 'تسجيل الوصول والمغادرة',
      questionEn: 'What are the standard check-in and check-out times?',
      questionAr: 'ما هي مواعيد تسجيل الوصول والمغادرة؟',
      answerEn: 'Check-in is from 15:00 and check-out is until 11:00. Our 24-hour front desk can hold luggage if you arrive earlier or depart later.',
      answerAr: 'يبدأ تسجيل الوصول من الساعة ١٥:٠٠ والمغادرة حتى الساعة ١١:٠٠. يتوفر مكتب استقبال على مدار ٢٤ ساعة لحفظ الأمتعة.',
      sortOrder: 1,
      isPublished: true,
    },
    {
      hotelId: hotel.id,
      categoryEn: 'Location & Transfers',
      categoryAr: 'الموقع والمواصلات',
      questionEn: 'Where is New Midtown located and do you offer airport shuttle?',
      questionAr: 'أين يقع نيو ميدتاون وهل تتوفر خدمة توصيل المطار؟',
      answerEn: 'We are located at 8 Gawad Housny, 4th Floor, Downtown Cairo, Egypt. Airport shuttle arrangements can be requested when booking or by calling +20 2 23900304.',
      answerAr: 'نقع في ٨ شارع جواد حسني، الطابق الرابع، وسط البلد، القاهرة. يمكن طلب خدمة النقل من المطار عند الحجز أو بالاتصال على +20 2 23900304.',
      sortOrder: 2,
      isPublished: true,
    },
    {
      hotelId: hotel.id,
      categoryEn: 'Pricing & Reservations',
      categoryAr: 'الأسعار والحجوزات',
      questionEn: 'Why do some room types show "Rate pending owner confirmation"?',
      questionAr: 'لماذا يظهر لبعض الغرف "السعر بانتظار تأكيد الإدارة"؟',
      answerEn: 'New Midtown never displays estimated or fabricated prices. Until the property management publishes official seasonal rates in the Admin Console, you can submit a live availability reservation request for direct front-desk confirmation.',
      answerAr: 'لا يعرض نيو ميدتاون أي أسعار تقديرية غير مؤكدة. لحين نشر الأسعار الرسمية من لوحة التحكم، يمكنك إرسال طلب حجز فعلي وفق التوافر ليتم تأكيده من مكتب الاستقبال.',
      sortOrder: 3,
      isPublished: true,
    },
  ]);

  await syncRealSiteContent(hotel.id);
}
