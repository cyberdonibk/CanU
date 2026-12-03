export type UserMode = 'customer' | 'provider';
export type AccountStatus = 'ACTIVE' | 'SUSPENDED';
export type AdminRole =
  | 'super_admin'
  | 'operations_admin'
  | 'finance_admin'
  | 'security_admin'
  | 'support_agent';

export type ProviderType = 'individual' | 'business';
export type VerificationStatus =
  | 'UNVERIFIED'
  | 'PENDING'
  | 'VERIFIED'
  | 'REJECTED'
  | 'SUSPENDED';

export type MarketplaceKind = 'product' | 'service' | 'errand' | 'custom';
export type ListingType = 'product' | 'service';
export type ListingStatus = 'ACTIVE' | 'PAUSED' | 'REMOVED';
export type RequestStatus =
  | 'OPEN'
  | 'IN_NEGOTIATION'
  | 'AWARDED'
  | 'COMPLETED'
  | 'CANCELLED';

export type OfferStatus =
  | 'SUBMITTED'
  | 'VIEWED'
  | 'COUNTEROFFERED'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'EXPIRED'
  | 'WITHDRAWN';

export type OrderStatus =
  | 'PENDING_PAYMENT'
  | 'CONFIRMED'
  | 'ACCEPTED_BY_PROVIDER'
  | 'IN_PROGRESS'
  | 'READY_FOR_COMPLETION'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'DISPUTED'
  | 'REFUNDED';

export type PaymentStatus = 'UNPAID' | 'PAID' | 'REFUNDED';

export interface UserPublic {
  uid: string;
  displayName: string;
  photoURL?: string;
  activeMode: UserMode;
  isProvider: boolean;
  isVerifiedProvider: boolean;
  status: AccountStatus;
  ratingAvg: number;
  reviewCount: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface UserPrivate {
  uid: string;
  email: string;
  phone?: string;
  savedAreaName?: string;
  savedAddress?: string;
  lat?: number;
  lng?: number;
  updatedAt: unknown;
}

export interface AdminRecord {
  uid: string;
  email: string;
  role: AdminRole;
  isActive: boolean;
  createdAt: unknown;
}

export interface ProviderProfile {
  uid: string;
  providerType: ProviderType;
  displayName: string;
  businessName?: string;
  businessRegNo?: string;
  bio?: string;
  categoryIds: string[];
  serviceTypes: MarketplaceKind[];
  areaName: string;
  lat: number;
  lng: number;
  radiusKm: number;
  isAvailable: boolean;
  availabilitySchedule?: string;
  verificationStatus: VerificationStatus;
  verificationDocNote?: string;
  ratingAvg: number;
  completedOrders: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface Category {
  id: string;
  name: string;
  kind: MarketplaceKind;
  commissionRatePct: number;
  keywords: string[];
  isActive: boolean;
}

export interface Listing {
  id?: string;
  providerId: string;
  providerName: string;
  title: string;
  description: string;
  categoryId: string;
  listingType: ListingType;
  priceNgn: number;
  unitLabel: string;
  areaName: string;
  lat: number;
  lng: number;
  imageUrl?: string;
  status: ListingStatus;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface CustomerRequest {
  id?: string;
  customerId: string;
  customerName: string;
  title: string;
  description: string;
  categoryId: string;
  requestType: MarketplaceKind;
  budgetMinNgn: number;
  budgetMaxNgn: number;
  deadlineIso: string;
  areaName: string;
  lat: number;
  lng: number;
  attachmentNames?: string[];
  status: RequestStatus;
  acceptedOfferId?: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface Offer {
  id?: string;
  requestId: string;
  customerId: string;
  providerId: string;
  providerName: string;
  providerArea?: string;
  providerRating?: number;
  isVerified?: boolean;
  distanceKm?: number;
  amountNgn: number;
  etaHours: number;
  scopeNote: string;
  counterAmountNgn?: number;
  counterNote?: string;
  counterBy?: 'customer' | 'provider';
  status: OfferStatus;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface Order {
  id?: string;
  requestId?: string;
  offerId?: string;
  listingId?: string;
  customerId: string;
  customerName: string;
  providerId: string;
  providerName: string;
  title: string;
  agreedAmountNgn: number;
  commissionRatePct: number;
  commissionAmountNgn: number;
  providerNetNgn: number;
  deliveryAreaName: string;
  paymentStatus: PaymentStatus;
  paymentTxRef?: string;
  status: OrderStatus;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ThreadMessage {
  id?: string;
  senderId: string;
  senderName: string;
  senderRole: 'customer' | 'provider';
  body: string;
  createdAt: unknown;
}

export interface PaymentRecord {
  id?: string;
  orderId: string;
  customerId: string;
  providerId: string;
  txRef: string;
  paystackReference?: string;
  amountNgn: number;
  commissionNgn: number;
  providerNetNgn: number;
  currency: 'NGN';
  status: 'PENDING' | 'VERIFIED' | 'FAILED' | 'REFUNDED';
  verifiedAt?: string;
  createdAt: unknown;
}

export interface Review {
  id?: string;
  orderId: string;
  customerId: string;
  customerName: string;
  providerId: string;
  rating: number;
  comment: string;
  createdAt: unknown;
}

export interface Dispute {
  id?: string;
  orderId: string;
  customerId: string;
  providerId: string;
  openedById: string;
  reason: string;
  details: string;
  status: 'OPEN' | 'UNDER_REVIEW' | 'RESOLVED_REFUND' | 'RESOLVED_RELEASE';
  resolutionNote?: string;
  resolvedBy?: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface AppNotification {
  id?: string;
  userId: string;
  title: string;
  body: string;
  entityType: 'request' | 'offer' | 'order' | 'payment' | 'verification' | 'system';
  entityId?: string;
  isRead: boolean;
  createdAt: unknown;
}

export interface AuditLog {
  id?: string;
  actorId: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt: unknown;
}

export interface SystemSettings {
  defaultCommissionPct: number;
  maintenanceMode: boolean;
  announcementBanner: string;
  matchingRadiusDefaultKm: number;
  updatedBy?: string;
  updatedAt: unknown;
}

export interface MatchResult {
  provider: ProviderProfile;
  distanceKm: number;
  matchScore: number;
  isWithinRadius: boolean;
  reasons: string[];
}
