import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  MapPin,
  MessageSquare,
  Plus,
  Scale,
  ShieldCheck,
  Star,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.tsx';
import {
  acceptOfferAndCreateOrder,
  cancelCustomerRequest,
  counterOffer,
  formatNgn,
  formatTimestamp,
  rejectOffer,
  subscribeRequestOffers,
} from '../../lib/firestoreService.ts';
import { rankProvidersForRequest } from '../../lib/matching.ts';
import type { Category, CustomerRequest, Offer, Order, ProviderProfile } from '../../types/marketplace.ts';
import { ProviderMatchesMap } from '../maps/ProviderMatchesMap.tsx';
import { ThreadPanel } from '../shared/ThreadPanel.tsx';

interface Props {
  requests: CustomerRequest[];
  providers: ProviderProfile[];
  categories: Category[];
  defaultCommissionPct: number;
  selectedRequestId: string | null;
  onSelectRequestId: (id: string | null) => void;
  onOpenRequestWizard: () => void;
  onOrderCreated: (order: Order) => void;
}

export function RequestsOffersView({
  requests,
  providers,
  categories,
  defaultCommissionPct,
  selectedRequestId,
  onSelectRequestId,
  onOpenRequestWizard,
  onOrderCreated,
}: Props) {
  const { user } = useAuth();
  const [offers, setOffers] = useState<Offer[]>([]);
  const [counterTarget, setCounterTarget] = useState<Offer | null>(null);
  const [counterAmount, setCounterAmount] = useState<number>(0);
  const [counterNote, setCounterNote] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const selectedRequest = useMemo(() => {
    if (selectedRequestId) {
      return requests.find((r) => r.id === selectedRequestId) || requests[0] || null;
    }
    return requests[0] || null;
  }, [requests, selectedRequestId]);

  useEffect(() => {
    if (!selectedRequest?.id || !user) {
      setOffers([]);
      return;
    }
    const unsub = subscribeRequestOffers(selectedRequest.id, user.uid, setOffers);
    return () => unsub();
  }, [selectedRequest?.id, user]);

  const matchedProviders = useMemo(() => {
    if (!selectedRequest) return [];
    return rankProvidersForRequest(
      {
        categoryId: selectedRequest.categoryId,
        requestType: selectedRequest.requestType,
        lat: selectedRequest.lat,
        lng: selectedRequest.lng,
      },
      providers
    );
  }, [selectedRequest, providers]);

  const handleAccept = async (offer: Offer) => {
    if (!selectedRequest || !offer.id) return;
    setBusyId(offer.id);
    setFeedback(null);
    try {
      const cat = categories.find((c) => c.id === selectedRequest.categoryId);
      const commissionPct = cat?.commissionRatePct ?? defaultCommissionPct;
      const order = await acceptOfferAndCreateOrder(selectedRequest, offer, commissionPct);
      onOrderCreated(order);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to accept offer.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSendCounter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!counterTarget?.id) return;
    setBusyId(counterTarget.id);
    setFeedback(null);
    try {
      await counterOffer(counterTarget, 'customer', counterAmount, counterNote);
      setCounterTarget(null);
      setCounterNote('');
      setFeedback('Counteroffer sent to provider.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to send counteroffer.');
    } finally {
      setBusyId(null);
    }
  };

  if (requests.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
        <MessageSquare className="w-8 h-8 text-emerald-600 mx-auto" />
        <h2 className="text-lg font-bold text-slate-900">No requests posted yet</h2>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          Tell CanYou what you need, set your target budget and area, and compare offers from verified local providers.
        </p>
        <button
          type="button"
          onClick={onOpenRequestWizard}
          className="min-h-[44px] px-5 inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Ask CanYou
        </button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Request List */}
      <aside className="lg:col-span-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">Your Requests ({requests.length})</h2>
          <button
            type="button"
            onClick={onOpenRequestWizard}
            className="min-h-[36px] px-3 inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Request
          </button>
        </div>

        <div className="space-y-2">
          {requests.map((req) => {
            const active = selectedRequest?.id === req.id;
            return (
              <button
                key={req.id}
                type="button"
                onClick={() => onSelectRequestId(req.id || null)}
                className={`w-full text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                  active
                    ? 'border-emerald-600 bg-emerald-50/40'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                  <span className="text-emerald-700 uppercase tracking-wide">{req.status.replace(/_/g, ' ')}</span>
                  <span className="text-slate-400">{formatTimestamp(req.createdAt)}</span>
                </div>
                <div className="font-bold text-sm text-slate-900 mt-1 line-clamp-2">{req.title}</div>
                <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                  {formatNgn(req.budgetMinNgn)} – {formatNgn(req.budgetMaxNgn)} · {req.areaName}
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Request Detail, Matches Map & Offers Comparison */}
      {selectedRequest && (
        <section className="lg:col-span-8 space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-emerald-700 uppercase tracking-wide">
                  {selectedRequest.requestType} · {selectedRequest.status.replace(/_/g, ' ')}
                </div>
                <h2 className="text-lg font-bold text-slate-900 mt-0.5">{selectedRequest.title}</h2>
              </div>
              {selectedRequest.status === 'OPEN' && selectedRequest.id && (
                <button
                  type="button"
                  onClick={() => void cancelCustomerRequest(selectedRequest.id!)}
                  className="min-h-[36px] px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel Request
                </button>
              )}
            </div>

            <p className="text-sm text-slate-700 whitespace-pre-wrap">{selectedRequest.description}</p>

            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 pt-1">
              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                Budget: {formatNgn(selectedRequest.budgetMinNgn)} – {formatNgn(selectedRequest.budgetMaxNgn)}
              </span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" />
                {selectedRequest.areaName}
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                Due {formatTimestamp(selectedRequest.deadlineIso)}
              </span>
            </div>
          </div>

          {feedback && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-medium text-emerald-900">
              {feedback}
            </div>
          )}

          {/* Offers Comparison */}
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              Offers Received ({offers.length})
            </h3>
            {offers.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-6 text-xs text-slate-600">
                Your request is live to {matchedProviders.length} matched local provider
                {matchedProviders.length === 1 ? '' : 's'}. Submitted quotes will appear here automatically.
              </div>
            ) : (
              <div className="space-y-3">
                {offers.map((offer) => {
                  const canAct =
                    ['OPEN', 'IN_NEGOTIATION'].includes(selectedRequest.status) &&
                    ['SUBMITTED', 'VIEWED', 'COUNTEROFFERED'].includes(offer.status);

                  return (
                    <div
                      key={offer.id}
                      className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                            <span>{offer.providerName}</span>
                            {offer.isVerified && (
                              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                            )}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-2 font-mono tabular-nums">
                            <span>{offer.providerArea || 'Local provider'}</span>
                            {typeof offer.distanceKm === 'number' && <span>· {offer.distanceKm} km</span>}
                            <span>· ETA {offer.etaHours}h</span>
                            {typeof offer.providerRating === 'number' && (
                              <span className="inline-flex items-center gap-0.5">
                                · <Star className="w-3 h-3 text-amber-500 fill-amber-500" />
                                {offer.providerRating.toFixed(1)}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="text-right">
                          <div className="text-lg font-bold font-mono tabular-nums text-slate-900">
                            {formatNgn(offer.amountNgn)}
                          </div>
                          <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
                            {offer.status}
                          </div>
                        </div>
                      </div>

                      <p className="text-xs text-slate-700 bg-slate-50 rounded-lg p-3">
                        {offer.scopeNote}
                      </p>

                      {offer.counterAmountNgn && (
                        <div className="text-xs bg-amber-50 border border-amber-200 rounded-lg p-2.5 text-amber-900">
                          Latest counteroffer ({offer.counterBy}):{' '}
                          <span className="font-mono font-semibold tabular-nums">
                            {formatNgn(offer.counterAmountNgn)}
                          </span>
                          {offer.counterNote ? ` — "${offer.counterNote}"` : ''}
                        </div>
                      )}

                      {canAct && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            disabled={busyId === offer.id}
                            onClick={() => void handleAccept(offer)}
                            className="min-h-[40px] px-4 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Accept & Pay
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCounterTarget(offer);
                              setCounterAmount(offer.amountNgn);
                            }}
                            className="min-h-[40px] px-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer"
                          >
                            <Scale className="w-3.5 h-3.5" />
                            Counteroffer
                          </button>
                          <button
                            type="button"
                            disabled={busyId === offer.id}
                            onClick={() => void rejectOffer(offer)}
                            className="min-h-[40px] px-3 inline-flex items-center gap-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Decline
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {counterTarget && (
            <form
              onSubmit={(e) => void handleSendCounter(e)}
              className="bg-white border border-emerald-600/40 rounded-xl p-4 space-y-3"
            >
              <div className="text-xs font-bold text-slate-900">
                Send Counteroffer to {counterTarget.providerName}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Proposed Price (₦ NGN)
                  </label>
                  <input
                    type="number"
                    min={500}
                    step={500}
                    required
                    value={counterAmount}
                    onChange={(e) => setCounterAmount(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Note / Reason
                  </label>
                  <input
                    type="text"
                    required
                    value={counterNote}
                    onChange={(e) => setCounterNote(e.target.value)}
                    placeholder="e.g. Can we agree on this price for same-day delivery?"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCounterTarget(null)}
                  className="px-3 py-2 text-xs font-semibold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Send Counteroffer
                </button>
              </div>
            </form>
          )}

          {/* Matched Providers Map & List */}
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              Matched Providers Near {selectedRequest.areaName} ({matchedProviders.length})
            </h3>
            <ProviderMatchesMap
              center={{ lat: selectedRequest.lat, lng: selectedRequest.lng }}
              centerLabel={selectedRequest.areaName}
              matches={matchedProviders}
            />
            {matchedProviders.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {matchedProviders.slice(0, 6).map((m) => (
                  <div
                    key={m.provider.uid}
                    className="bg-white border border-slate-200 rounded-xl p-3.5 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between font-bold text-slate-900">
                      <span>{m.provider.businessName || m.provider.displayName}</span>
                      <span className="font-mono tabular-nums text-emerald-700">
                        {m.matchScore}% match
                      </span>
                    </div>
                    <div className="text-slate-500">
                      {m.reasons.slice(0, 3).join(' · ')}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {selectedRequest.id && (
            <ThreadPanel
              parentType="requests"
              parentId={selectedRequest.id}
              senderRole="customer"
              title="Request Clarification Thread"
            />
          )}
        </section>
      )}
    </div>
  );
}
