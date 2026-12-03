import type { OfferStatus, OrderStatus } from '../types/marketplace.ts';

const OFFER_TRANSITIONS: Record<OfferStatus, OfferStatus[]> = {
  SUBMITTED: ['VIEWED', 'COUNTEROFFERED', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'WITHDRAWN'],
  VIEWED: ['COUNTEROFFERED', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'WITHDRAWN'],
  COUNTEROFFERED: ['COUNTEROFFERED', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'WITHDRAWN'],
  ACCEPTED: [],
  REJECTED: [],
  EXPIRED: [],
  WITHDRAWN: [],
};

const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING_PAYMENT: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['ACCEPTED_BY_PROVIDER', 'CANCELLED', 'DISPUTED'],
  ACCEPTED_BY_PROVIDER: ['IN_PROGRESS', 'CANCELLED', 'DISPUTED'],
  IN_PROGRESS: ['READY_FOR_COMPLETION', 'DISPUTED'],
  READY_FOR_COMPLETION: ['COMPLETED', 'DISPUTED'],
  COMPLETED: [],
  CANCELLED: [],
  DISPUTED: ['REFUNDED', 'COMPLETED'],
  REFUNDED: [],
};

export function canTransitionOffer(from: OfferStatus, to: OfferStatus): boolean {
  return OFFER_TRANSITIONS[from]?.includes(to) ?? false;
}

export function canTransitionOrder(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from]?.includes(to) ?? false;
}

export interface CommissionBreakdown {
  agreedAmountNgn: number;
  commissionRatePct: number;
  commissionAmountNgn: number;
  providerNetNgn: number;
}

export function computeCommissionBreakdown(
  agreedAmountNgn: number,
  commissionRatePct: number
): CommissionBreakdown {
  if (!Number.isFinite(agreedAmountNgn) || agreedAmountNgn <= 0) {
    throw new Error('Agreed amount must be positive.');
  }
  const clampedRate = Math.max(0, Math.min(50, commissionRatePct));
  const commissionAmountNgn = Math.round((agreedAmountNgn * clampedRate) / 100);
  const providerNetNgn = Math.max(0, Math.round(agreedAmountNgn) - commissionAmountNgn);
  return {
    agreedAmountNgn: Math.round(agreedAmountNgn),
    commissionRatePct: clampedRate,
    commissionAmountNgn,
    providerNetNgn,
  };
}
