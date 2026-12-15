export type Locale = 'en' | 'ar';
export type ThemeMode = 'light' | 'dark';

export interface HotelInfo {
  id: number;
  slug: string;
  nameEn: string;
  nameAr: string;
  categoryEn: string;
  categoryAr: string;
  addressEn: string;
  addressAr: string;
  cityEn: string;
  cityAr: string;
  countryEn: string;
  countryAr: string;
  phonePrimary: string;
  phoneSecondary: string | null;
  publicEmail: string | null;
  checkInTime: string;
  checkOutTime: string;
  latitude: string | null;
  longitude: string | null;
  defaultCurrency: string;
  taxRatePercent: string | null;
  cityTaxPerNight: string | null;
  cancellationPolicyEn: string | null;
  cancellationPolicyAr: string | null;
  minStayNights: number;
  maxStayNights: number;
  directBookingPaymentMode: string;
}

export interface FacilityItem {
  id: number;
  slug: string;
  nameEn: string;
  nameAr: string;
  descriptionEn: string;
  descriptionAr: string;
  iconName: string;
  category: string;
  isActive: boolean;
  displayOrder: number;
}

export interface AmenityItem {
  id: number;
  slug: string;
  nameEn: string;
  nameAr: string;
  iconName: string;
}

export interface MediaAssetItem {
  id?: number;
  assetId?: number;
  fileName?: string;
  storagePath: string;
  category?: string;
  altEn: string;
  altAr: string;
  captionEn: string | null;
  captionAr: string | null;
  isPrimary?: boolean;
  licenseStatus?: string;
}

export interface RoomTypeItem {
  id: number;
  slug: string;
  nameEn: string;
  nameAr: string;
  shortDescEn: string;
  shortDescAr: string;
  descriptionEn: string;
  descriptionAr: string;
  areaSqm: number;
  maxGuests: number;
  maxAdults: number;
  maxChildren: number;
  bedConfigEn: string;
  bedConfigAr: string;
  viewType: string | null;
  baseRate: string | null;
  weekendRate: string | null;
  currency: string;
  isFeatured: boolean;
  isActive: boolean;
  displayOrder: number;
  amenities: AmenityItem[];
  images: MediaAssetItem[];
}

export interface AvailabilityOption {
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
  nightlyBreakdown: Array<{
    date: string;
    rate: number | null;
    source: string;
  }>;
  averageNightlyRate: number | null;
  subtotalPerRoom: number | null;
  subtotalAllRooms: number | null;
  discountAmount: number;
  taxAmount: number | null;
  totalAmount: number | null;
}

export interface ContentPageItem {
  id: number;
  slug: string;
  titleEn: string;
  titleAr: string;
  subtitleEn: string | null;
  subtitleAr: string | null;
  bodyEn: string;
  bodyAr: string;
  status: string;
  revision: number;
  seoTitleEn: string | null;
  seoTitleAr: string | null;
  seoDescEn: string | null;
  seoDescAr: string | null;
  updatedAt: string;
}

export interface FaqItem {
  id: number;
  categoryEn: string;
  categoryAr: string;
  questionEn: string;
  questionAr: string;
  answerEn: string;
  answerAr: string;
  sortOrder: number;
  isPublished: boolean;
}

export interface ReviewItem {
  id: number;
  guestName: string;
  sourceType: string;
  rating: number;
  commentEn: string | null;
  commentAr: string | null;
  isApproved: boolean;
  stayDate: string | null;
  createdAt: string;
}

export interface SourceOfTruthItem {
  id: number;
  fieldKey: string;
  dataCategory: string;
  sourceUrl: string;
  originalValue: string;
  classification: string;
  verificationStatus: string;
  safeToPublish: boolean;
  notes: string | null;
}

export interface StaffUserProfile {
  id: number;
  uid: string;
  email: string;
  fullName: string | null;
  roleSlug: string;
  roleNameEn: string;
  roleNameAr: string;
  permissions: string[];
}
