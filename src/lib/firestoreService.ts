import {
  collection,
  collectionGroup,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_SYSTEM_SETTINGS,
  SAMPLE_ADMIN_LISTINGS,
} from '../data/seedCatalog.ts';
import { db, handleFirestoreError, OperationType } from './firebase.ts';
import { canTransitionOrder, computeCommissionBreakdown } from './orderStateMachine.ts';
import type {
  AccountStatus,
  AdminRecord,
  AdminRole,
  AppNotification,
  AuditLog,
  Category,
  CustomerRequest,
  Dispute,
  Listing,
  MarketplaceKind,
  Offer,
  Order,
  OrderStatus,
  PaymentRecord,
  ProviderProfile,
  ProviderType,
  Review,
  SystemSettings,
  ThreadMessage,
  UserPublic,
  VerificationStatus,
} from '../types/marketplace.ts';

function newDocId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 16);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function formatNgn(amount: number): string {
  return `₦${Math.round(amount).toLocaleString('en-NG')}`;
}

export function formatTimestamp(ts: unknown): string {
  if (!ts) return 'Just now';
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate().toLocaleString('en-NG', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  if (typeof ts === 'string') {
    const d = new Date(ts);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleString('en-NG', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    }
  }
  return 'Just now';
}

// ---------- Subscriptions ----------

export function subscribeCategories(onData: (items: Category[]) => void) {
  return onSnapshot(
    query(collection(db, 'categories'), where('isActive', '==', true)),
    (snap) => {
      const items = snap.docs.map((d) => d.data() as Category);
      onData(items.length > 0 ? items : DEFAULT_CATEGORIES);
    },
    () => {
      onData(DEFAULT_CATEGORIES);
    }
  );
}

export function subscribeAllCategoriesAdmin(onData: (items: Category[]) => void) {
  return onSnapshot(
    collection(db, 'categories'),
    (snap) => {
      const items = snap.docs.map((d) => d.data() as Category);
      onData(items.length > 0 ? items : DEFAULT_CATEGORIES);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'categories')
  );
}

export function subscribeSystemSettings(onData: (settings: SystemSettings) => void) {
  return onSnapshot(
    doc(db, 'system_settings', 'global'),
    (snap) => {
      if (snap.exists()) {
        onData(snap.data() as SystemSettings);
      } else {
        onData({ ...DEFAULT_SYSTEM_SETTINGS, updatedAt: null });
      }
    },
    () => {
      onData({ ...DEFAULT_SYSTEM_SETTINGS, updatedAt: null });
    }
  );
}

export function subscribeVerifiedProviders(onData: (items: ProviderProfile[]) => void) {
  return onSnapshot(
    query(collection(db, 'providers'), where('verificationStatus', '==', 'VERIFIED')),
    (snap) => onData(snap.docs.map((d) => d.data() as ProviderProfile)),
    (err) => console.error('Verified providers listener error:', err)
  );
}

export function subscribeActiveListings(onData: (items: Listing[]) => void) {
  return onSnapshot(
    query(collection(db, 'listings'), where('status', '==', 'ACTIVE')),
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Listing) }));
      onData(items);
    },
    (err) => console.error('Listings listener error:', err)
  );
}

export function subscribeMyListings(providerId: string, onData: (items: Listing[]) => void) {
  return onSnapshot(
    query(collection(db, 'listings'), where('providerId', '==', providerId)),
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Listing) }))),
    (err) => handleFirestoreError(err, OperationType.LIST, 'listings')
  );
}

export function subscribeOpenRequests(onData: (items: CustomerRequest[]) => void) {
  return onSnapshot(
    query(collection(db, 'requests'), where('status', 'in', ['OPEN', 'IN_NEGOTIATION'])),
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as CustomerRequest) }))),
    (err) => console.error('Open requests listener error:', err)
  );
}

export function subscribeCustomerRequests(customerId: string, onData: (items: CustomerRequest[]) => void) {
  return onSnapshot(
    query(collection(db, 'requests'), where('customerId', '==', customerId)),
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as CustomerRequest) }))),
    (err) => handleFirestoreError(err, OperationType.LIST, 'requests')
  );
}

export function subscribeRequestOffers(
  requestId: string,
  customerId: string,
  onData: (items: Offer[]) => void
) {
  return onSnapshot(
    query(collection(db, 'requests', requestId, 'offers'), where('customerId', '==', customerId)),
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Offer) }))),
    (err) => handleFirestoreError(err, OperationType.LIST, `requests/${requestId}/offers`)
  );
}

export function subscribeProviderOffers(providerId: string, onData: (items: Offer[]) => void) {
  return onSnapshot(
    query(collectionGroup(db, 'offers'), where('providerId', '==', providerId)),
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Offer) }))),
    (err) => handleFirestoreError(err, OperationType.LIST, 'offers')
  );
}

export function subscribeCustomerOrders(customerId: string, onData: (items: Order[]) => void) {
  return onSnapshot(
    query(collection(db, 'orders'), where('customerId', '==', customerId)),
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Order) }))),
    (err) => handleFirestoreError(err, OperationType.LIST, 'orders')
  );
}

export function subscribeProviderOrders(providerId: string, onData: (items: Order[]) => void) {
  return onSnapshot(
    query(collection(db, 'orders'), where('providerId', '==', providerId)),
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Order) }))),
    (err) => handleFirestoreError(err, OperationType.LIST, 'orders')
  );
}

export function subscribeThreadMessages(
  parentType: 'requests' | 'orders',
  parentId: string,
  onData: (items: ThreadMessage[]) => void
) {
  return onSnapshot(
    query(collection(db, parentType, parentId, 'messages'), orderBy('createdAt', 'asc')),
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as ThreadMessage) }))),
    (err) => handleFirestoreError(err, OperationType.LIST, `${parentType}/${parentId}/messages`)
  );
}

export function subscribeNotifications(userId: string, onData: (items: AppNotification[]) => void) {
  return onSnapshot(
    query(collection(db, 'notifications'), where('userId', '==', userId)),
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as AppNotification) }));
      onData(items);
    },
    (err) => console.error('Notifications listener error:', err)
  );
}

export function subscribeReviews(onData: (items: Review[]) => void) {
  return onSnapshot(
    collection(db, 'reviews'),
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Review) }))),
    (err) => console.error('Reviews listener error:', err)
  );
}

export function subscribeUserDisputes(userId: string, role: 'customer' | 'provider', onData: (items: Dispute[]) => void) {
  const field = role === 'customer' ? 'customerId' : 'providerId';
  return onSnapshot(
    query(collection(db, 'disputes'), where(field, '==', userId)),
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Dispute) }))),
    (err) => console.error('Disputes listener error:', err)
  );
}

// ---------- Provider Onboarding & Listings ----------

export async function saveProviderProfile(
  uid: string,
  existingProfile: ProviderProfile | null,
  input: {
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
    verificationDocNote?: string;
    requestVerification?: boolean;
  }
) {
  const providerRef = doc(db, 'providers', uid);
  const userRef = doc(db, 'users', uid);

  const nextVerification: VerificationStatus =
    existingProfile?.verificationStatus === 'VERIFIED'
      ? 'VERIFIED'
      : input.requestVerification
      ? 'PENDING'
      : existingProfile?.verificationStatus || 'PENDING';

  const payload: Record<string, unknown> = {
    uid,
    providerType: input.providerType,
    displayName: input.displayName.trim().slice(0, 100),
    categoryIds: input.categoryIds.slice(0, 10),
    serviceTypes: input.serviceTypes.slice(0, 5),
    areaName: input.areaName.trim().slice(0, 120),
    lat: input.lat,
    lng: input.lng,
    radiusKm: Math.max(1, Math.min(100, Math.round(input.radiusKm))),
    isAvailable: input.isAvailable,
    verificationStatus: nextVerification,
    ratingAvg: existingProfile?.ratingAvg ?? 0,
    completedOrders: existingProfile?.completedOrders ?? 0,
    createdAt: existingProfile ? existingProfile.createdAt : serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.businessName?.trim()) payload.businessName = input.businessName.trim().slice(0, 120);
  if (input.businessRegNo?.trim()) payload.businessRegNo = input.businessRegNo.trim().slice(0, 60);
  if (input.bio?.trim()) payload.bio = input.bio.trim().slice(0, 500);
  if (input.availabilitySchedule?.trim()) {
    payload.availabilitySchedule = input.availabilitySchedule.trim().slice(0, 120);
  }
  if (input.verificationDocNote?.trim()) {
    payload.verificationDocNote = input.verificationDocNote.trim().slice(0, 240);
  }

  try {
    if (existingProfile) {
      await setDoc(providerRef, payload, { merge: false });
    } else {
      await setDoc(providerRef, payload);
    }
    await updateDoc(userRef, {
      isProvider: true,
      activeMode: 'provider',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `providers/${uid}`);
  }
}

export async function toggleProviderAvailability(profile: ProviderProfile, isAvailable: boolean) {
  try {
    await updateDoc(doc(db, 'providers', profile.uid), {
      isAvailable,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `providers/${profile.uid}`);
  }
}

export async function saveListing(
  providerId: string,
  providerName: string,
  input: {
    id?: string;
    title: string;
    description: string;
    categoryId: string;
    listingType: 'product' | 'service';
    priceNgn: number;
    unitLabel: string;
    areaName: string;
    lat: number;
    lng: number;
    imageUrl?: string;
    status: 'ACTIVE' | 'PAUSED' | 'REMOVED';
  }
) {
  const listingId = input.id || newDocId('lst');
  const ref = doc(db, 'listings', listingId);

  try {
    if (input.id) {
      const updatePayload: Record<string, unknown> = {
        title: input.title.trim().slice(0, 120),
        description: input.description.trim().slice(0, 600),
        categoryId: input.categoryId,
        listingType: input.listingType,
        priceNgn: Math.round(input.priceNgn),
        unitLabel: input.unitLabel.trim().slice(0, 40),
        areaName: input.areaName.trim().slice(0, 120),
        lat: input.lat,
        lng: input.lng,
        status: input.status,
        updatedAt: serverTimestamp(),
      };
      if (input.imageUrl?.trim()) updatePayload.imageUrl = input.imageUrl.trim().slice(0, 400);
      await updateDoc(ref, updatePayload);
    } else {
      const createPayload: Record<string, unknown> = {
        providerId,
        providerName: providerName.trim().slice(0, 100),
        title: input.title.trim().slice(0, 120),
        description: input.description.trim().slice(0, 600),
        categoryId: input.categoryId,
        listingType: input.listingType,
        priceNgn: Math.round(input.priceNgn),
        unitLabel: input.unitLabel.trim().slice(0, 40),
        areaName: input.areaName.trim().slice(0, 120),
        lat: input.lat,
        lng: input.lng,
        status: input.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (input.imageUrl?.trim()) createPayload.imageUrl = input.imageUrl.trim().slice(0, 400);
      await setDoc(ref, createPayload);
    }
    return listingId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `listings/${listingId}`);
  }
}

// ---------- Requests, Offers & Negotiation ----------

export async function createCustomerRequest(
  customerId: string,
  customerName: string,
  input: {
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
  }
) {
  const requestId = newDocId('req');
  const payload: Record<string, unknown> = {
    customerId,
    customerName: customerName.trim().slice(0, 80),
    title: input.title.trim().slice(0, 140),
    description: input.description.trim().slice(0, 1000),
    categoryId: input.categoryId,
    requestType: input.requestType,
    budgetMinNgn: Math.max(0, Math.round(input.budgetMinNgn)),
    budgetMaxNgn: Math.max(Math.round(input.budgetMinNgn), Math.round(input.budgetMaxNgn)),
    deadlineIso: input.deadlineIso.slice(0, 40),
    areaName: input.areaName.trim().slice(0, 120),
    lat: input.lat,
    lng: input.lng,
    status: 'OPEN',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.attachmentNames && input.attachmentNames.length > 0) {
    payload.attachmentNames = input.attachmentNames.slice(0, 5);
  }

  try {
    await setDoc(doc(db, 'requests', requestId), payload);
    return requestId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `requests/${requestId}`);
  }
}

export async function cancelCustomerRequest(requestId: string) {
  try {
    await updateDoc(doc(db, 'requests', requestId), {
      status: 'CANCELLED',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `requests/${requestId}`);
  }
}

export async function submitOffer(
  request: CustomerRequest,
  provider: ProviderProfile,
  input: {
    amountNgn: number;
    etaHours: number;
    scopeNote: string;
    distanceKm: number;
  }
) {
  if (!request.id) throw new Error('Request ID missing');
  const offerId = newDocId('off');
  const offerPayload: Record<string, unknown> = {
    requestId: request.id,
    customerId: request.customerId,
    providerId: provider.uid,
    providerName: provider.businessName || provider.displayName,
    providerArea: provider.areaName,
    providerRating: provider.ratingAvg,
    isVerified: provider.verificationStatus === 'VERIFIED',
    distanceKm: input.distanceKm,
    amountNgn: Math.round(input.amountNgn),
    etaHours: Math.max(1, Math.min(720, Math.round(input.etaHours))),
    scopeNote: input.scopeNote.trim().slice(0, 600),
    status: 'SUBMITTED',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const notifId = newDocId('ntf');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'requests', request.id, 'offers', offerId), offerPayload);
    batch.set(doc(db, 'notifications', notifId), {
      userId: request.customerId,
      title: 'New offer received',
      body: `${provider.businessName || provider.displayName} offered ${formatNgn(input.amountNgn)} for "${request.title.slice(0, 60)}".`,
      entityType: 'offer',
      entityId: request.id,
      isRead: false,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return offerId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `requests/${request.id}/offers/${offerId}`);
  }
}

export async function counterOffer(
  offer: Offer,
  role: 'customer' | 'provider',
  counterAmountNgn: number,
  counterNote: string
) {
  if (!offer.id) throw new Error('Offer ID missing');
  const ref = doc(db, 'requests', offer.requestId, 'offers', offer.id);
  const recipientId = role === 'customer' ? offer.providerId : offer.customerId;
  const notifId = newDocId('ntf');

  try {
    const batch = writeBatch(db);
    if (role === 'customer') {
      batch.update(ref, {
        status: 'COUNTEROFFERED',
        counterAmountNgn: Math.round(counterAmountNgn),
        counterNote: counterNote.trim().slice(0, 400),
        counterBy: 'customer',
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(ref, {
        amountNgn: Math.round(counterAmountNgn),
        status: 'COUNTEROFFERED',
        counterAmountNgn: Math.round(counterAmountNgn),
        counterNote: counterNote.trim().slice(0, 400),
        counterBy: 'provider',
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'notifications', notifId), {
      userId: recipientId,
      title: 'Counteroffer update',
      body: `New counteroffer of ${formatNgn(counterAmountNgn)} posted in negotiation.`,
      entityType: 'offer',
      entityId: offer.requestId,
      isRead: false,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `requests/${offer.requestId}/offers/${offer.id}`);
  }
}

export async function rejectOffer(offer: Offer) {
  if (!offer.id) throw new Error('Offer ID missing');
  try {
    await updateDoc(doc(db, 'requests', offer.requestId, 'offers', offer.id), {
      status: 'REJECTED',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `requests/${offer.requestId}/offers/${offer.id}`);
  }
}

export async function acceptOfferAndCreateOrder(
  request: CustomerRequest,
  offer: Offer,
  commissionRatePct: number
): Promise<Order> {
  if (!request.id || !offer.id) throw new Error('Missing request or offer ID');

  const orderId = newDocId('ord');
  const agreed =
    offer.counterBy === 'customer' && offer.status === 'COUNTEROFFERED'
      ? offer.amountNgn
      : offer.counterAmountNgn && offer.counterBy === 'provider'
      ? offer.counterAmountNgn
      : offer.amountNgn;

  const breakdown = computeCommissionBreakdown(agreed, commissionRatePct);
  const reqRef = doc(db, 'requests', request.id);
  const offerRef = doc(db, 'requests', request.id, 'offers', offer.id);
  const orderRef = doc(db, 'orders', orderId);
  const notifRef = doc(db, 'notifications', newDocId('ntf'));

  const orderPayload: Order = {
    id: orderId,
    requestId: request.id,
    offerId: offer.id,
    customerId: request.customerId,
    customerName: request.customerName,
    providerId: offer.providerId,
    providerName: offer.providerName,
    title: request.title.slice(0, 140),
    agreedAmountNgn: breakdown.agreedAmountNgn,
    commissionRatePct: breakdown.commissionRatePct,
    commissionAmountNgn: breakdown.commissionAmountNgn,
    providerNetNgn: breakdown.providerNetNgn,
    deliveryAreaName: request.areaName,
    paymentStatus: 'UNPAID',
    status: 'PENDING_PAYMENT',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await runTransaction(db, async (tx) => {
      const reqSnap = await tx.get(reqRef);
      const offerSnap = await tx.get(offerRef);
      if (!reqSnap.exists() || !offerSnap.exists()) {
        throw new Error('Request or offer no longer exists.');
      }
      const reqData = reqSnap.data() as CustomerRequest;
      const offerData = offerSnap.data() as Offer;
      if (reqData.status !== 'OPEN' && reqData.status !== 'IN_NEGOTIATION') {
        throw new Error('This request has already been awarded or closed.');
      }
      if (!['SUBMITTED', 'VIEWED', 'COUNTEROFFERED'].includes(offerData.status)) {
        throw new Error('This offer is no longer available for acceptance.');
      }

      tx.update(offerRef, {
        status: 'ACCEPTED',
        updatedAt: serverTimestamp(),
      });
      tx.update(reqRef, {
        status: 'AWARDED',
        acceptedOfferId: offer.id,
        updatedAt: serverTimestamp(),
      });
      const { id: _ignoreId, ...firestoreOrder } = orderPayload;
      tx.set(orderRef, firestoreOrder);
      tx.set(notifRef, {
        userId: offer.providerId,
        title: 'Your offer was accepted',
        body: `${request.customerName} accepted your offer for "${request.title.slice(0, 50)}".`,
        entityType: 'order',
        entityId: orderId,
        isRead: false,
        createdAt: serverTimestamp(),
      });
    });

    return orderPayload;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `orders/${orderId}`);
  }
}

export async function createOrderFromListing(
  customer: { uid: string; displayName: string },
  listing: Listing,
  deliveryAreaName: string,
  commissionRatePct: number
): Promise<Order> {
  if (!listing.id) throw new Error('Listing ID missing');
  const orderId = newDocId('ord');
  const breakdown = computeCommissionBreakdown(listing.priceNgn, commissionRatePct);

  const orderPayload: Order = {
    id: orderId,
    listingId: listing.id,
    customerId: customer.uid,
    customerName: customer.displayName.slice(0, 80),
    providerId: listing.providerId,
    providerName: listing.providerName,
    title: listing.title.slice(0, 140),
    agreedAmountNgn: breakdown.agreedAmountNgn,
    commissionRatePct: breakdown.commissionRatePct,
    commissionAmountNgn: breakdown.commissionAmountNgn,
    providerNetNgn: breakdown.providerNetNgn,
    deliveryAreaName: deliveryAreaName.slice(0, 120),
    paymentStatus: 'UNPAID',
    status: 'PENDING_PAYMENT',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    const { id: _ignoreId, ...firestoreOrder } = orderPayload;
    batch.set(doc(db, 'orders', orderId), firestoreOrder);
    batch.set(doc(db, 'notifications', newDocId('ntf')), {
      userId: listing.providerId,
      title: 'New direct listing order',
      body: `${customer.displayName} started an order for "${listing.title.slice(0, 50)}".`,
      entityType: 'order',
      entityId: orderId,
      isRead: false,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return orderPayload;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `orders/${orderId}`);
  }
}

// ---------- Payments, Order Lifecycle, Messaging, Reviews, Disputes ----------

export async function recordVerifiedOrderPayment(
  order: Order,
  verification: {
    txRef: string;
    paystackReference: string;
    verifiedAt: string;
  }
) {
  if (!order.id) throw new Error('Order ID missing');
  const paymentId = verification.txRef.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'orders', order.id), {
      status: 'CONFIRMED',
      paymentStatus: 'PAID',
      paymentTxRef: verification.txRef,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'payments', paymentId), {
      orderId: order.id,
      customerId: order.customerId,
      providerId: order.providerId,
      txRef: verification.txRef,
      paystackReference: verification.paystackReference,
      amountNgn: order.agreedAmountNgn,
      commissionNgn: order.commissionAmountNgn,
      providerNetNgn: order.providerNetNgn,
      currency: 'NGN',
      status: 'VERIFIED',
      verifiedAt: verification.verifiedAt,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'notifications', newDocId('ntf')), {
      userId: order.providerId,
      title: 'Escrow payment confirmed',
      body: `Payment of ${formatNgn(order.agreedAmountNgn)} verified for "${order.title.slice(0, 50)}".`,
      entityType: 'payment',
      entityId: order.id,
      isRead: false,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `payments/${paymentId}`);
  }
}

export async function transitionOrderStatus(
  order: Order,
  nextStatus: OrderStatus,
  actorRole: 'customer' | 'provider'
) {
  if (!order.id) throw new Error('Order ID missing');
  if (!canTransitionOrder(order.status, nextStatus)) {
    throw new Error(`Invalid transition from ${order.status} to ${nextStatus}`);
  }

  const recipientId = actorRole === 'customer' ? order.providerId : order.customerId;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'orders', order.id), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
    if (nextStatus === 'COMPLETED' && order.requestId && actorRole === 'customer') {
      batch.update(doc(db, 'requests', order.requestId), {
        status: 'COMPLETED',
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'notifications', newDocId('ntf')), {
      userId: recipientId,
      title: 'Order status updated',
      body: `Order "${order.title.slice(0, 45)}" is now ${nextStatus.replace(/_/g, ' ')}.`,
      entityType: 'order',
      entityId: order.id,
      isRead: false,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
  }
}

export async function postThreadMessage(
  parentType: 'requests' | 'orders',
  parentId: string,
  sender: { uid: string; displayName: string },
  senderRole: 'customer' | 'provider',
  body: string
) {
  const trimmed = body.trim().slice(0, 1000);
  if (!trimmed) return;
  const msgId = newDocId('msg');
  try {
    await setDoc(doc(db, parentType, parentId, 'messages', msgId), {
      senderId: sender.uid,
      senderName: sender.displayName.slice(0, 80),
      senderRole,
      body: trimmed,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${parentType}/${parentId}/messages/${msgId}`);
  }
}

export async function submitReview(
  order: Order,
  customerName: string,
  rating: number,
  comment: string
) {
  if (!order.id) throw new Error('Order ID missing');
  try {
    await setDoc(doc(db, 'reviews', order.id), {
      orderId: order.id,
      customerId: order.customerId,
      customerName: customerName.slice(0, 80),
      providerId: order.providerId,
      rating: Math.max(1, Math.min(5, Math.round(rating))),
      comment: comment.trim().slice(0, 500),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `reviews/${order.id}`);
  }
}

export async function openDispute(
  order: Order,
  openedById: string,
  reason: string,
  details: string
) {
  if (!order.id) throw new Error('Order ID missing');
  const disputeId = newDocId('dsp');
  const recipientId = openedById === order.customerId ? order.providerId : order.customerId;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'disputes', disputeId), {
      orderId: order.id,
      customerId: order.customerId,
      providerId: order.providerId,
      openedById,
      reason: reason.trim().slice(0, 120),
      details: details.trim().slice(0, 800),
      status: 'OPEN',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'orders', order.id), {
      status: 'DISPUTED',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'notifications', newDocId('ntf')), {
      userId: recipientId,
      title: 'Order dispute opened',
      body: `A dispute was opened on "${order.title.slice(0, 45)}". Operations review is pending.`,
      entityType: 'order',
      entityId: order.id,
      isRead: false,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `disputes/${disputeId}`);
  }
}

export async function markNotificationRead(notificationId: string) {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), {
      isRead: true,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

// ---------- Admin Portal Operations & Audit Logging ----------

async function appendAuditLog(
  batch: ReturnType<typeof writeBatch>,
  admin: { uid: string; email: string },
  action: string,
  targetType: string,
  targetId: string,
  summary: string
) {
  batch.set(doc(db, 'audit_logs', newDocId('aud')), {
    actorId: admin.uid,
    actorEmail: admin.email,
    action: action.slice(0, 80),
    targetType: targetType.slice(0, 60),
    targetId: targetId.slice(0, 128),
    summary: summary.slice(0, 300),
    createdAt: serverTimestamp(),
  });
}

export async function fetchAdminSnapshot() {
  try {
    const [
      usersSnap,
      adminsSnap,
      providersSnap,
      categoriesSnap,
      listingsSnap,
      requestsSnap,
      ordersSnap,
      paymentsSnap,
      disputesSnap,
      auditSnap,
    ] = await Promise.all([
      getDocs(collection(db, 'users')),
      getDocs(collection(db, 'admins')),
      getDocs(collection(db, 'providers')),
      getDocs(collection(db, 'categories')),
      getDocs(collection(db, 'listings')),
      getDocs(collection(db, 'requests')),
      getDocs(collection(db, 'orders')),
      getDocs(collection(db, 'payments')),
      getDocs(collection(db, 'disputes')),
      getDocs(query(collection(db, 'audit_logs'), orderBy('createdAt', 'desc'))),
    ]);

    return {
      users: usersSnap.docs.map((d) => d.data() as UserPublic),
      admins: adminsSnap.docs.map((d) => d.data() as AdminRecord),
      providers: providersSnap.docs.map((d) => d.data() as ProviderProfile),
      categories: categoriesSnap.docs.map((d) => d.data() as Category),
      listings: listingsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Listing) })),
      requests: requestsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as CustomerRequest) })),
      orders: ordersSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Order) })),
      payments: paymentsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as PaymentRecord) })),
      disputes: disputesSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Dispute) })),
      auditLogs: auditSnap.docs.map((d) => ({ id: d.id, ...(d.data() as AuditLog) })),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admin_snapshot');
  }
}

export async function adminSeedCatalogAndSettings(admin: {
  uid: string;
  email: string;
  displayName: string;
}) {
  try {
    const batch = writeBatch(db);
    for (const cat of DEFAULT_CATEGORIES) {
      batch.set(doc(db, 'categories', cat.id), cat, { merge: true });
    }
    const settingsRef = doc(db, 'system_settings', 'global');
    const settingsSnap = await getDoc(settingsRef);
    if (!settingsSnap.exists()) {
      batch.set(settingsRef, {
        ...DEFAULT_SYSTEM_SETTINGS,
        updatedBy: admin.email,
        updatedAt: serverTimestamp(),
      });
    }

    // Also ensure admin has a verified demo provider + sample listings if none exist yet
    const providerRef = doc(db, 'providers', admin.uid);
    const providerSnap = await getDoc(providerRef);
    if (!providerSnap.exists()) {
      batch.set(providerRef, {
        uid: admin.uid,
        providerType: 'business',
        displayName: admin.displayName || 'CanYou Verified Hub',
        businessName: 'CanYou Direct Abuja Hub',
        bio: 'Verified local hub fulfilling electronics sourcing, certified AC & home repairs, and express Abuja errands.',
        categoryIds: DEFAULT_CATEGORIES.map((c) => c.id),
        serviceTypes: ['product', 'service', 'errand', 'custom'],
        areaName: 'Wuse II, Abuja',
        lat: 9.0765,
        lng: 7.4756,
        radiusKm: 25,
        isAvailable: true,
        availabilitySchedule: 'Mon–Sat, 8:00 AM – 7:00 PM',
        verificationStatus: 'VERIFIED',
        ratingAvg: 4.9,
        completedOrders: 18,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', admin.uid), {
        isProvider: true,
        isVerifiedProvider: true,
        updatedAt: serverTimestamp(),
      });
    }

    const existingListings = await getDocs(query(collection(db, 'listings'), where('providerId', '==', admin.uid)));
    if (existingListings.empty) {
      for (const sample of SAMPLE_ADMIN_LISTINGS) {
        batch.set(doc(db, 'listings', newDocId('lst')), {
          providerId: admin.uid,
          providerName: 'CanYou Direct Abuja Hub',
          title: sample.title,
          description: sample.description,
          categoryId: sample.categoryId,
          listingType: sample.listingType,
          priceNgn: sample.priceNgn,
          unitLabel: sample.unitLabel,
          areaName: 'Wuse II, Abuja',
          lat: 9.0765,
          lng: 7.4756,
          imageUrl: sample.imageUrl,
          status: 'ACTIVE',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    await appendAuditLog(
      batch,
      admin,
      'SEED_MARKETPLACE_CATALOG',
      'system',
      'global',
      'Seeded default marketplace categories, system settings, and sample verified catalog.'
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'categories/seed');
  }
}

export async function adminSetUserStatus(
  admin: { uid: string; email: string },
  targetUid: string,
  status: AccountStatus
) {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', targetUid), {
      status,
      updatedAt: serverTimestamp(),
    });
    await appendAuditLog(
      batch,
      admin,
      'USER_STATUS_UPDATED',
      'user',
      targetUid,
      `Set user account status to ${status}`
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function adminAssignRole(
  admin: { uid: string; email: string },
  targetUid: string,
  targetEmail: string,
  role: AdminRole,
  isActive: boolean
) {
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'admins', targetUid), {
      uid: targetUid,
      email: targetEmail,
      role,
      isActive,
      createdAt: serverTimestamp(),
    });
    await appendAuditLog(
      batch,
      admin,
      'ADMIN_ROLE_UPDATED',
      'admin',
      targetUid,
      `Assigned ${role} (active=${isActive}) to ${targetEmail}`
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `admins/${targetUid}`);
  }
}

export async function adminVerifyProvider(
  admin: { uid: string; email: string },
  providerId: string,
  verificationStatus: VerificationStatus
) {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'providers', providerId), {
      verificationStatus,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', providerId), {
      isVerifiedProvider: verificationStatus === 'VERIFIED',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'notifications', newDocId('ntf')), {
      userId: providerId,
      title: 'Provider verification update',
      body: `Your CanYou provider verification status is now ${verificationStatus}.`,
      entityType: 'verification',
      entityId: providerId,
      isRead: false,
      createdAt: serverTimestamp(),
    });
    await appendAuditLog(
      batch,
      admin,
      'PROVIDER_VERIFICATION_UPDATED',
      'provider',
      providerId,
      `Updated provider verification status to ${verificationStatus}`
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `providers/${providerId}`);
  }
}

export async function adminSaveCategory(admin: { uid: string; email: string }, category: Category) {
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'categories', category.id), category);
    await appendAuditLog(
      batch,
      admin,
      'CATEGORY_UPDATED',
      'category',
      category.id,
      `Saved category "${category.name}" (${category.commissionRatePct}% commission, active=${category.isActive})`
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `categories/${category.id}`);
  }
}

export async function adminSaveSystemSettings(
  admin: { uid: string; email: string },
  settings: Omit<SystemSettings, 'updatedAt' | 'updatedBy'>
) {
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'system_settings', 'global'), {
      ...settings,
      updatedBy: admin.email,
      updatedAt: serverTimestamp(),
    });
    await appendAuditLog(
      batch,
      admin,
      'SYSTEM_SETTINGS_UPDATED',
      'system_settings',
      'global',
      `Updated commission=${settings.defaultCommissionPct}%, maintenance=${settings.maintenanceMode}, radius=${settings.matchingRadiusDefaultKm}km`
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'system_settings/global');
  }
}

export async function adminResolveDispute(
  admin: { uid: string; email: string },
  dispute: Dispute,
  resolution: 'RESOLVED_REFUND' | 'RESOLVED_RELEASE',
  resolutionNote: string,
  payment?: PaymentRecord
) {
  if (!dispute.id) throw new Error('Dispute ID missing');
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'disputes', dispute.id), {
      status: resolution,
      resolutionNote: resolutionNote.trim().slice(0, 500),
      resolvedBy: admin.email,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'orders', dispute.orderId), {
      status: resolution === 'RESOLVED_REFUND' ? 'REFUNDED' : 'COMPLETED',
      paymentStatus: resolution === 'RESOLVED_REFUND' ? 'REFUNDED' : 'PAID',
      updatedAt: serverTimestamp(),
    });
    if (payment?.id && resolution === 'RESOLVED_REFUND') {
      batch.update(doc(db, 'payments', payment.id), {
        status: 'REFUNDED',
      });
    }
    await appendAuditLog(
      batch,
      admin,
      'DISPUTE_RESOLVED',
      'dispute',
      dispute.id,
      `Resolved dispute ${dispute.id} on order ${dispute.orderId} as ${resolution}`
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `disputes/${dispute.id}`);
  }
}
