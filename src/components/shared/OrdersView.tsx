import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  PackageCheck,
  Star,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.tsx';
import {
  formatNgn,
  formatTimestamp,
  openDispute,
  submitReview,
  transitionOrderStatus,
} from '../../lib/firestoreService.ts';
import type { Order, Review } from '../../types/marketplace.ts';
import { ThreadPanel } from '../shared/ThreadPanel.tsx';

interface Props {
  orders: Order[];
  reviews: Review[];
  role: 'customer' | 'provider';
  onPayOrder: (order: Order) => void;
}

export function OrdersView({ orders, reviews, role, onPayOrder }: Props) {
  const { user, userPublic } = useAuth();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [disputeOrder, setDisputeOrder] = useState<Order | null>(null);
  const [disputeReason, setDisputeReason] = useState('');
  const [disputeDetails, setDisputeDetails] = useState('');
  const [reviewOrder, setReviewOrder] = useState<Order | null>(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);

  const selectedOrder =
    (selectedId && orders.find((o) => o.id === selectedId)) || orders[0] || null;

  const reviewedOrderIds = new Set(reviews.map((r) => r.orderId));

  const handleTransition = async (order: Order, nextStatus: Order['status']) => {
    setBusy(true);
    try {
      await transitionOrderStatus(order, nextStatus, role);
    } finally {
      setBusy(false);
    }
  };

  const handleDisputeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disputeOrder || !user) return;
    setBusy(true);
    try {
      await openDispute(disputeOrder, user.uid, disputeReason, disputeDetails);
      setDisputeOrder(null);
      setDisputeReason('');
      setDisputeDetails('');
    } finally {
      setBusy(false);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewOrder || !userPublic) return;
    setBusy(true);
    try {
      await submitReview(reviewOrder, userPublic.displayName, rating, comment);
      setReviewOrder(null);
      setComment('');
      setRating(5);
    } finally {
      setBusy(false);
    }
  };

  if (orders.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-2">
        <PackageCheck className="w-8 h-8 text-slate-400 mx-auto" />
        <h2 className="text-base font-bold text-slate-900">No orders yet</h2>
        <p className="text-xs text-slate-500">
          {role === 'customer'
            ? 'Accept a provider offer or order a fixed listing to track escrow payment and delivery here.'
            : 'Orders awarded to you will appear here for fulfillment updates and payout tracking.'}
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <aside className="lg:col-span-4 space-y-2">
        <h2 className="text-sm font-bold text-slate-900 mb-2">
          {role === 'customer' ? 'Your Orders' : 'Provider Fulfillment Queue'} ({orders.length})
        </h2>
        {orders.map((order) => {
          const active = selectedOrder?.id === order.id;
          return (
            <button
              key={order.id}
              type="button"
              onClick={() => setSelectedId(order.id || null)}
              className={`w-full text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                active
                  ? 'border-emerald-600 bg-emerald-50/40'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-semibold">
                <span className="text-emerald-700 uppercase">
                  {order.status.replace(/_/g, ' ')}
                </span>
                <span className="text-slate-400">{formatTimestamp(order.updatedAt)}</span>
              </div>
              <div className="font-bold text-sm text-slate-900 mt-1 line-clamp-1">
                {order.title}
              </div>
              <div className="text-xs text-slate-500 mt-1 flex justify-between font-mono tabular-nums">
                <span>
                  {role === 'customer' ? order.providerName : order.customerName}
                </span>
                <span className="font-semibold text-slate-900">
                  {formatNgn(order.agreedAmountNgn)}
                </span>
              </div>
            </button>
          );
        })}
      </aside>

      {selectedOrder && (
        <section className="lg:col-span-8 space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-emerald-700 uppercase tracking-wide">
                  {selectedOrder.status.replace(/_/g, ' ')} · Payment: {selectedOrder.paymentStatus}
                </div>
                <h2 className="text-lg font-bold text-slate-900 mt-0.5">{selectedOrder.title}</h2>
                <div className="text-xs text-slate-500 mt-1">
                  {role === 'customer'
                    ? `Provider: ${selectedOrder.providerName}`
                    : `Customer: ${selectedOrder.customerName}`}{' '}
                  · Area: {selectedOrder.deliveryAreaName}
                </div>
              </div>
              <div className="text-right font-mono tabular-nums">
                <div className="text-xl font-bold text-slate-900">
                  {formatNgn(selectedOrder.agreedAmountNgn)}
                </div>
                <div className="text-[11px] text-slate-500">
                  Provider Net: {formatNgn(selectedOrder.providerNetNgn)} ({selectedOrder.commissionRatePct}% fee)
                </div>
              </div>
            </div>

            {selectedOrder.paymentTxRef && (
              <div className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 font-mono text-slate-600">
                Payment Ref: {selectedOrder.paymentTxRef}
              </div>
            )}

            {/* State-Machine Actions */}
            <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
              {role === 'customer' && selectedOrder.status === 'PENDING_PAYMENT' && (
                <>
                  <button
                    type="button"
                    onClick={() => onPayOrder(selectedOrder)}
                    className="min-h-[42px] px-4 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    <CreditCard className="w-4 h-4" />
                    Pay with Paystack
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleTransition(selectedOrder, 'CANCELLED')}
                    className="min-h-[42px] px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel Order
                  </button>
                </>
              )}

              {role === 'customer' && selectedOrder.status === 'CONFIRMED' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleTransition(selectedOrder, 'CANCELLED')}
                  className="min-h-[42px] px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel Before Start
                </button>
              )}

              {role === 'customer' &&
                ['ACCEPTED_BY_PROVIDER', 'IN_PROGRESS', 'READY_FOR_COMPLETION'].includes(
                  selectedOrder.status
                ) && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleTransition(selectedOrder, 'COMPLETED')}
                    className="min-h-[42px] px-4 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Confirm Delivery & Complete
                  </button>
                )}

              {role === 'customer' &&
                selectedOrder.status === 'COMPLETED' &&
                selectedOrder.id &&
                !reviewedOrderIds.has(selectedOrder.id) && (
                  <button
                    type="button"
                    onClick={() => setReviewOrder(selectedOrder)}
                    className="min-h-[42px] px-4 inline-flex items-center gap-1.5 rounded-lg border border-emerald-600 text-emerald-700 hover:bg-emerald-50 text-xs font-semibold cursor-pointer"
                  >
                    <Star className="w-4 h-4" />
                    Leave Provider Review
                  </button>
                )}

              {role === 'provider' && selectedOrder.status === 'CONFIRMED' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleTransition(selectedOrder, 'ACCEPTED_BY_PROVIDER')}
                  className="min-h-[42px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Accept & Schedule Order
                </button>
              )}

              {role === 'provider' && selectedOrder.status === 'ACCEPTED_BY_PROVIDER' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleTransition(selectedOrder, 'IN_PROGRESS')}
                  className="min-h-[42px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Start Fulfillment
                </button>
              )}

              {role === 'provider' && selectedOrder.status === 'IN_PROGRESS' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleTransition(selectedOrder, 'READY_FOR_COMPLETION')}
                  className="min-h-[42px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Mark Ready for Customer Sign-Off
                </button>
              )}

              {['CONFIRMED', 'ACCEPTED_BY_PROVIDER', 'IN_PROGRESS', 'READY_FOR_COMPLETION'].includes(
                selectedOrder.status
              ) &&
                !(role === 'provider' && selectedOrder.status === 'READY_FOR_COMPLETION') && (
                  <button
                    type="button"
                    onClick={() => setDisputeOrder(selectedOrder)}
                    className="min-h-[42px] px-3 inline-flex items-center gap-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold cursor-pointer"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Report Issue / Dispute
                  </button>
                )}
            </div>
          </div>

          {reviewOrder && reviewOrder.id === selectedOrder.id && (
            <form
              onSubmit={(e) => void handleReviewSubmit(e)}
              className="bg-white border border-emerald-600/40 rounded-xl p-4 space-y-3"
            >
              <div className="text-sm font-bold text-slate-900">Rate {reviewOrder.providerName}</div>
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setRating(n)}
                    className={`p-2 rounded-lg border cursor-pointer ${
                      rating >= n
                        ? 'bg-amber-50 border-amber-300 text-amber-600'
                        : 'bg-white border-slate-200 text-slate-400'
                    }`}
                  >
                    <Star className="w-4 h-4 fill-current" />
                  </button>
                ))}
              </div>
              <textarea
                rows={2}
                required
                minLength={2}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Share how well the provider delivered…"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReviewOrder(null)}
                  className="px-3 py-2 text-xs font-semibold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                >
                  Submit Review
                </button>
              </div>
            </form>
          )}

          {disputeOrder?.id === selectedOrder.id && (
            <form
              onSubmit={(e) => void handleDisputeSubmit(e)}
              className="bg-white border border-rose-300 rounded-xl p-4 space-y-3"
            >
              <div className="text-sm font-bold text-rose-900">Open Order Dispute</div>
              <input
                type="text"
                required
                minLength={3}
                value={disputeReason}
                onChange={(e) => setDisputeReason(e.target.value)}
                placeholder="Short reason (e.g. Delayed delivery or item mismatch)"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <textarea
                rows={3}
                required
                minLength={5}
                value={disputeDetails}
                onChange={(e) => setDisputeDetails(e.target.value)}
                placeholder="Provide clear context for CanYou Operations review…"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDisputeOrder(null)}
                  className="px-3 py-2 text-xs font-semibold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                >
                  Submit Dispute
                </button>
              </div>
            </form>
          )}

          {selectedOrder.id && (
            <ThreadPanel
              parentType="orders"
              parentId={selectedOrder.id}
              senderRole={role}
              title="Order Coordination Messages"
            />
          )}
        </section>
      )}
    </div>
  );
}
