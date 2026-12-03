import { useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  CheckCircle2,
  MapPin,
  Plus,
  Send,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { CATEGORY_IMAGES } from '../../data/seedCatalog.ts';
import {
  counterOffer,
  formatNgn,
  formatTimestamp,
  saveListing,
  saveProviderProfile,
  submitOffer,
  subscribeMyListings,
  subscribeOpenRequests,
  subscribeProviderOffers,
  toggleProviderAvailability,
} from '../../lib/firestoreService.ts';
import { calculateDistanceKm } from '../../lib/matching.ts';
import type {
  Category,
  CustomerRequest,
  Listing,
  MarketplaceKind,
  Offer,
  Order,
  ProviderType,
} from '../../types/marketplace.ts';
import { LocationPickerMap, type PickedLocation } from '../maps/LocationPickerMap.tsx';
import { ThreadPanel } from '../shared/ThreadPanel.tsx';

interface Props {
  categories: Category[];
  providerOrders: Order[];
}

export function ProviderWorkspaceView({ categories, providerOrders }: Props) {
  const { user, userPublic, userPrivate, providerProfile } = useAuth();
  const [subTab, setSubTab] = useState<'feed' | 'offers' | 'listings' | 'earnings' | 'profile'>(
    providerProfile ? 'feed' : 'profile'
  );
  const [openRequests, setOpenRequests] = useState<CustomerRequest[]>([]);
  const [myOffers, setMyOffers] = useState<Offer[]>([]);
  const [myListings, setMyListings] = useState<Listing[]>([]);

  // Offer Composer State
  const [offerTarget, setOfferTarget] = useState<CustomerRequest | null>(null);
  const [offerAmount, setOfferAmount] = useState(15000);
  const [offerEta, setOfferEta] = useState(4);
  const [offerScope, setOfferScope] = useState('');
  const [chatReqId, setChatReqId] = useState<string | null>(null);

  // Provider Counter-response State
  const [reviseOffer, setReviseOffer] = useState<Offer | null>(null);
  const [reviseAmount, setReviseAmount] = useState(0);
  const [reviseNote, setReviseNote] = useState('');

  // Listing Composer State
  const [showListingForm, setShowListingForm] = useState(false);
  const [editingListingId, setEditingListingId] = useState<string | undefined>(undefined);
  const [lstTitle, setLstTitle] = useState('');
  const [lstDesc, setLstDesc] = useState('');
  const [lstCat, setLstCat] = useState(categories[0]?.id || 'electronics-gadgets');
  const [lstType, setLstType] = useState<'product' | 'service'>('service');
  const [lstPrice, setLstPrice] = useState(10000);
  const [lstUnit, setLstUnit] = useState('per job');

  // Onboarding / Profile Form State
  const [providerType, setProviderType] = useState<ProviderType>(
    providerProfile?.providerType || 'individual'
  );
  const [displayName, setDisplayName] = useState(
    providerProfile?.displayName || userPublic?.displayName || ''
  );
  const [businessName, setBusinessName] = useState(providerProfile?.businessName || '');
  const [businessRegNo, setBusinessRegNo] = useState(providerProfile?.businessRegNo || '');
  const [bio, setBio] = useState(providerProfile?.bio || '');
  const [selectedCats, setSelectedCats] = useState<string[]>(
    providerProfile?.categoryIds || [categories[0]?.id || 'home-repairs']
  );
  const [selectedTypes, setSelectedTypes] = useState<MarketplaceKind[]>(
    providerProfile?.serviceTypes || ['service', 'errand']
  );
  const [radiusKm, setRadiusKm] = useState(providerProfile?.radiusKm || 15);
  const [schedule, setSchedule] = useState(
    providerProfile?.availabilitySchedule || 'Mon–Sat, 8:00 AM – 6:00 PM'
  );
  const [docNote, setDocNote] = useState(
    providerProfile?.verificationDocNote || 'National ID / Business CAC verified contact details submitted'
  );
  const [hubLoc, setHubLoc] = useState<PickedLocation>({
    areaName: providerProfile?.areaName || userPrivate?.savedAreaName || 'Wuse II, Abuja',
    lat: providerProfile?.lat ?? userPrivate?.lat ?? 9.0765,
    lng: providerProfile?.lng ?? userPrivate?.lng ?? 7.4756,
  });

  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (providerProfile) {
      setProviderType(providerProfile.providerType);
      setDisplayName(providerProfile.displayName);
      setBusinessName(providerProfile.businessName || '');
      setBusinessRegNo(providerProfile.businessRegNo || '');
      setBio(providerProfile.bio || '');
      setSelectedCats(providerProfile.categoryIds);
      setSelectedTypes(providerProfile.serviceTypes);
      setRadiusKm(providerProfile.radiusKm);
      setSchedule(providerProfile.availabilitySchedule || '');
      setDocNote(providerProfile.verificationDocNote || '');
      setHubLoc({
        areaName: providerProfile.areaName,
        lat: providerProfile.lat,
        lng: providerProfile.lng,
      });
    }
  }, [providerProfile]);

  useEffect(() => {
    if (!user) return;
    const unsubReqs = subscribeOpenRequests(setOpenRequests);
    const unsubOffers = subscribeProviderOffers(user.uid, setMyOffers);
    const unsubListings = subscribeMyListings(user.uid, setMyListings);
    return () => {
      unsubReqs();
      unsubOffers();
      unsubListings();
    };
  }, [user]);

  const rankedRequests = useMemo(() => {
    if (!providerProfile) return [];
    return openRequests
      .filter((r) => r.customerId !== user?.uid)
      .map((req) => {
        const dist = calculateDistanceKm(providerProfile.lat, providerProfile.lng, req.lat, req.lng);
        const catMatch = providerProfile.categoryIds.includes(req.categoryId);
        return { req, dist, catMatch };
      })
      .filter((x) => x.dist <= providerProfile.radiusKm || x.catMatch)
      .sort((a, b) => {
        if (a.catMatch !== b.catMatch) return a.catMatch ? -1 : 1;
        return a.dist - b.dist;
      });
  }, [openRequests, providerProfile, user?.uid]);

  const earningsSummary = useMemo(() => {
    let completedNet = 0;
    let activeEscrowNet = 0;
    let totalCommission = 0;
    for (const o of providerOrders) {
      if (o.status === 'COMPLETED') {
        completedNet += o.providerNetNgn;
        totalCommission += o.commissionAmountNgn;
      } else if (o.paymentStatus === 'PAID' && o.status !== 'REFUNDED') {
        activeEscrowNet += o.providerNetNgn;
      }
    }
    return { completedNet, activeEscrowNet, totalCommission };
  }, [providerOrders]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (selectedCats.length === 0 || selectedTypes.length === 0) {
      setToast('Select at least one category and one fulfillment type.');
      return;
    }
    setSaving(true);
    setToast(null);
    try {
      await saveProviderProfile(user.uid, providerProfile, {
        providerType,
        displayName: displayName || userPublic?.displayName || 'CanYou Provider',
        businessName,
        businessRegNo,
        bio,
        categoryIds: selectedCats,
        serviceTypes: selectedTypes,
        areaName: hubLoc.areaName,
        lat: hubLoc.lat,
        lng: hubLoc.lng,
        radiusKm,
        isAvailable: providerProfile?.isAvailable ?? true,
        availabilitySchedule: schedule,
        verificationDocNote: docNote,
        requestVerification: true,
      });
      setToast('Provider profile saved and verification submitted.');
      setSubTab('feed');
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Unable to save provider profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleSendOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!offerTarget || !providerProfile) return;
    setSaving(true);
    setToast(null);
    try {
      const dist = calculateDistanceKm(
        providerProfile.lat,
        providerProfile.lng,
        offerTarget.lat,
        offerTarget.lng
      );
      await submitOffer(offerTarget, providerProfile, {
        amountNgn: offerAmount,
        etaHours: offerEta,
        scopeNote: offerScope,
        distanceKm: dist,
      });
      setOfferTarget(null);
      setOfferScope('');
      setToast('Offer submitted to customer.');
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Unable to submit offer.');
    } finally {
      setSaving(false);
    }
  };

  const handleReviseOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviseOffer) return;
    setSaving(true);
    try {
      await counterOffer(reviseOffer, 'provider', reviseAmount, reviseNote);
      setReviseOffer(null);
      setReviseNote('');
      setToast('Updated quote sent to customer.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveListing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !providerProfile) return;
    setSaving(true);
    try {
      await saveListing(user.uid, providerProfile.businessName || providerProfile.displayName, {
        id: editingListingId,
        title: lstTitle,
        description: lstDesc,
        categoryId: lstCat,
        listingType: lstType,
        priceNgn: lstPrice,
        unitLabel: lstUnit,
        areaName: providerProfile.areaName,
        lat: providerProfile.lat,
        lng: providerProfile.lng,
        imageUrl: CATEGORY_IMAGES[lstCat],
        status: 'ACTIVE',
      });
      setShowListingForm(false);
      setEditingListingId(undefined);
      setLstTitle('');
      setLstDesc('');
      setToast('Fixed-price listing saved.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Provider Header Status */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Briefcase className="w-5 h-5 text-emerald-600" />
            <h2 className="text-lg font-bold text-slate-900">
              {providerProfile
                ? providerProfile.businessName || providerProfile.displayName
                : 'Become a CanYou Provider'}
            </h2>
            {providerProfile?.verificationStatus === 'VERIFIED' && (
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
            )}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {providerProfile
              ? `Verification: ${providerProfile.verificationStatus} · Hub: ${providerProfile.areaName} (${providerProfile.radiusKm} km radius)`
              : 'Complete your provider profile to respond to nearby customer requests and publish fixed listings.'}
          </p>
        </div>

        {providerProfile && (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() =>
                void toggleProviderAvailability(providerProfile, !providerProfile.isAvailable)
              }
              className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                providerProfile.isAvailable
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-slate-100 border-slate-200 text-slate-600'
              }`}
            >
              {providerProfile.isAvailable ? 'Available for Requests' : 'Paused / Unavailable'}
            </button>
          </div>
        )}
      </div>

      {/* Sub-navigation */}
      {providerProfile && (
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
          {(
            [
              ['feed', `Matching Requests (${rankedRequests.length})`],
              ['offers', `My Offers (${myOffers.length})`],
              ['listings', `My Listings (${myListings.length})`],
              ['earnings', 'Earnings & Payouts'],
              ['profile', 'Hub & Profile'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSubTab(key)}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                subTab === key
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {toast && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-medium text-emerald-900">
          {toast}
        </div>
      )}

      {/* Feed */}
      {subTab === 'feed' && providerProfile && (
        <div className="space-y-4">
          {rankedRequests.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
              No open requests currently match your coverage radius ({providerProfile.radiusKm} km) or categories.
            </div>
          ) : (
            rankedRequests.map(({ req, dist, catMatch }) => {
              const alreadyQuoted = myOffers.some((o) => o.requestId === req.id);
              return (
                <div
                  key={req.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="text-xs text-slate-500">
                        {req.requestType} · {req.areaName} ·{' '}
                        <span className="font-mono tabular-nums">{dist} km away</span>
                        {catMatch ? ' · Category match' : ''}
                      </div>
                      <h3 className="text-base font-bold text-slate-900 mt-0.5">{req.title}</h3>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <div className="text-sm font-bold text-slate-900">
                        {formatNgn(req.budgetMinNgn)} – {formatNgn(req.budgetMaxNgn)}
                      </div>
                      <div className="text-[11px] text-slate-500">Customer Budget</div>
                    </div>
                  </div>
                  <p className="text-xs text-slate-700 whitespace-pre-wrap">{req.description}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <span className="text-xs text-slate-500">
                      Posted by {req.customerName} · Due {formatTimestamp(req.deadlineIso)}
                    </span>
                    <div className="flex items-center gap-2">
                      {req.id && (
                        <button
                          type="button"
                          onClick={() => setChatReqId(chatReqId === req.id ? null : req.id!)}
                          className="min-h-[38px] px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          {chatReqId === req.id ? 'Hide Q&A' : 'Ask Question'}
                        </button>
                      )}
                      {alreadyQuoted ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                          <CheckCircle2 className="w-4 h-4" />
                          Offer Sent
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setOfferTarget(req);
                            setOfferAmount(Math.round((req.budgetMinNgn + req.budgetMaxNgn) / 2) || 5000);
                          }}
                          className="min-h-[38px] px-4 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          Send Offer
                        </button>
                      )}
                    </div>
                  </div>
                  {chatReqId === req.id && req.id && (
                    <ThreadPanel
                      parentType="requests"
                      parentId={req.id}
                      senderRole="provider"
                      title="Clarify Request Scope"
                    />
                  )}
                </div>
              );
            })
          )}

          {offerTarget && (
            <form
              onSubmit={(e) => void handleSendOffer(e)}
              className="bg-white border-2 border-emerald-600 rounded-xl p-5 space-y-3"
            >
              <div className="text-sm font-bold text-slate-900">
                Submit Offer for: {offerTarget.title}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Quoted Amount (₦ NGN)
                  </label>
                  <input
                    type="number"
                    min={500}
                    step={500}
                    required
                    value={offerAmount}
                    onChange={(e) => setOfferAmount(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Estimated Completion (Hours)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={720}
                    required
                    value={offerEta}
                    onChange={(e) => setOfferEta(Number(e.target.value) || 1)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Scope & Guarantee Note
                </label>
                <textarea
                  rows={3}
                  required
                  minLength={3}
                  value={offerScope}
                  onChange={(e) => setOfferScope(e.target.value)}
                  placeholder="Describe what is included, materials/delivery timeline, and warranty…"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setOfferTarget(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Submit Quote
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Provider Submitted Offers */}
      {subTab === 'offers' && (
        <div className="space-y-3">
          {myOffers.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-6 text-xs text-slate-500">
              You have not submitted any offers yet.
            </div>
          ) : (
            myOffers.map((off) => (
              <div key={off.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="text-sm font-bold font-mono tabular-nums text-slate-900">
                    {formatNgn(off.amountNgn)} · ETA {off.etaHours}h
                  </div>
                  <div className="text-xs font-semibold uppercase text-emerald-700">{off.status}</div>
                </div>
                <p className="text-xs text-slate-600">{off.scopeNote}</p>
                {off.counterAmountNgn && off.counterBy === 'customer' && (
                  <div className="text-xs bg-amber-50 border border-amber-200 rounded-lg p-2.5 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Customer proposed{' '}
                      <strong className="font-mono tabular-nums">
                        {formatNgn(off.counterAmountNgn)}
                      </strong>
                      {off.counterNote ? ` — "${off.counterNote}"` : ''}
                    </span>
                    {['SUBMITTED', 'VIEWED', 'COUNTEROFFERED'].includes(off.status) && (
                      <button
                        type="button"
                        onClick={() => {
                          setReviseOffer(off);
                          setReviseAmount(off.counterAmountNgn || off.amountNgn);
                          setReviseNote('Accepted customer counteroffer terms');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold text-xs cursor-pointer"
                      >
                        Respond / Accept Counter
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))
          )}

          {reviseOffer && (
            <form
              onSubmit={(e) => void handleReviseOffer(e)}
              className="bg-white border border-emerald-600/40 rounded-xl p-4 space-y-3"
            >
              <div className="text-xs font-bold text-slate-900">Update Quote / Accept Counteroffer</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="number"
                  min={500}
                  step={500}
                  required
                  value={reviseAmount}
                  onChange={(e) => setReviseAmount(Number(e.target.value) || 0)}
                  className="px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  required
                  value={reviseNote}
                  onChange={(e) => setReviseNote(e.target.value)}
                  className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReviseOffer(null)}
                  className="px-3 py-2 text-xs text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                >
                  Send Updated Quote
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* My Fixed Listings */}
      {subTab === 'listings' && providerProfile && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <h3 className="text-sm font-bold text-slate-900">Fixed-Price Offerings</h3>
            <button
              type="button"
              onClick={() => {
                setEditingListingId(undefined);
                setLstTitle('');
                setLstDesc('');
                setShowListingForm(true);
              }}
              className="min-h-[38px] px-3.5 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Listing
            </button>
          </div>

          {showListingForm && (
            <form
              onSubmit={(e) => void handleSaveListing(e)}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  minLength={3}
                  value={lstTitle}
                  onChange={(e) => setLstTitle(e.target.value)}
                  placeholder="Listing title (e.g. Split AC Servicing)"
                  className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
                <select
                  value={lstCat}
                  onChange={(e) => setLstCat(e.target.value)}
                  className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                rows={2}
                required
                minLength={5}
                value={lstDesc}
                onChange={(e) => setLstDesc(e.target.value)}
                placeholder="Describe what the customer receives…"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select
                  value={lstType}
                  onChange={(e) => setLstType(e.target.value as 'product' | 'service')}
                  className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
                >
                  <option value="service">Service</option>
                  <option value="product">Product</option>
                </select>
                <input
                  type="number"
                  min={500}
                  step={500}
                  required
                  value={lstPrice}
                  onChange={(e) => setLstPrice(Number(e.target.value) || 0)}
                  className="px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  required
                  value={lstUnit}
                  onChange={(e) => setLstUnit(e.target.value)}
                  placeholder="per unit / per job"
                  className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowListingForm(false)}
                  className="px-3 py-2 text-xs text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                >
                  Publish Listing
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {myListings.map((lst) => (
              <div
                key={lst.id}
                className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-emerald-700">{lst.status}</span>
                    <span className="font-mono tabular-nums font-bold text-slate-900">
                      {formatNgn(lst.priceNgn)} {lst.unitLabel}
                    </span>
                  </div>
                  <div className="font-bold text-sm text-slate-900 mt-1">{lst.title}</div>
                  <div className="text-xs text-slate-600 mt-1 line-clamp-2">{lst.description}</div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void saveListing(
                        providerProfile.uid,
                        providerProfile.businessName || providerProfile.displayName,
                        {
                          ...lst,
                          status: lst.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE',
                        }
                      )
                    }
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    {lst.status === 'ACTIVE' ? 'Pause' : 'Activate'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Earnings Ledger */}
      {subTab === 'earnings' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500 flex items-center gap-1.5">
                <Wallet className="w-3.5 h-3.5 text-emerald-600" />
                Released Net Earnings
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {formatNgn(earningsSummary.completedNet)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">In Active Escrow</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {formatNgn(earningsSummary.activeEscrowNet)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Platform Commission Deducted</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {formatNgn(earningsSummary.totalCommission)}
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 text-xs font-bold text-slate-900">
              Order Payout Ledger
            </div>
            <div className="divide-y divide-slate-100">
              {providerOrders.length === 0 ? (
                <div className="p-6 text-xs text-slate-500">No provider orders recorded yet.</div>
              ) : (
                providerOrders.map((o) => (
                  <div
                    key={o.id}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-slate-900">{o.title}</div>
                      <div className="text-slate-500">
                        {o.customerName} · {o.status.replace(/_/g, ' ')}
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <div className="font-bold text-slate-900">{formatNgn(o.providerNetNgn)} net</div>
                      <div className="text-slate-400">Gross {formatNgn(o.agreedAmountNgn)}</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Onboarding / Profile Editor */}
      {(subTab === 'profile' || !providerProfile) && (
        <form
          onSubmit={(e) => void handleSaveProfile(e)}
          className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5"
        >
          <div>
            <h3 className="text-base font-bold text-slate-900">Provider Profile & Service Hub</h3>
            <p className="text-xs text-slate-500">
              Set your service categories, coverage radius, and verification details.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Provider Type</label>
              <select
                value={providerType}
                onChange={(e) => setProviderType(e.target.value as ProviderType)}
                className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-xl"
              >
                <option value="individual">Individual Specialist / Runner</option>
                <option value="business">Registered Business / Merchant</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Display Name</label>
              <input
                type="text"
                required
                minLength={2}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-xl"
              />
            </div>
          </div>

          {providerType === 'business' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Business Name</label>
                <input
                  type="text"
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  CAC / Business Reg. No (Optional)
                </label>
                <input
                  type="text"
                  value={businessRegNo}
                  onChange={(e) => setBusinessRegNo(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-xl"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Bio & Capabilities</label>
            <textarea
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Summarize your skills, tools, or inventory…"
              className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-xl"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">Categories Served</label>
            <div className="flex flex-wrap gap-2">
              {categories.map((cat) => {
                const active = selectedCats.includes(cat.id);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() =>
                      setSelectedCats((prev) =>
                        prev.includes(cat.id)
                          ? prev.filter((id) => id !== cat.id)
                          : [...prev, cat.id]
                      )
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                      active
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {cat.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">Fulfillment Modes</label>
            <div className="flex flex-wrap gap-2">
              {(['product', 'service', 'errand', 'custom'] as const).map((kind) => {
                const active = selectedTypes.includes(kind);
                return (
                  <button
                    key={kind}
                    type="button"
                    onClick={() =>
                      setSelectedTypes((prev) =>
                        prev.includes(kind) ? prev.filter((k) => k !== kind) : [...prev, kind]
                      )
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border capitalize cursor-pointer ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {kind}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Coverage Radius (km)
              </label>
              <input
                type="number"
                min={1}
                max={100}
                value={radiusKm}
                onChange={(e) => setRadiusKm(Number(e.target.value) || 10)}
                className="w-full px-3 py-2.5 text-sm font-mono tabular-nums border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Working Hours
              </label>
              <input
                type="text"
                value={schedule}
                onChange={(e) => setSchedule(e.target.value)}
                className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Verification Reference Note
              </label>
              <input
                type="text"
                value={docNote}
                onChange={(e) => setDocNote(e.target.value)}
                className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-xl"
              />
            </div>
          </div>

          <div>
            <div className="text-xs font-semibold text-slate-700 mb-2 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-emerald-600" />
              Base Service Hub Location
            </div>
            <LocationPickerMap value={hubLoc} onChange={setHubLoc} heightClass="h-52" />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-6 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
            >
              {saving ? 'Saving…' : 'Save Provider Profile & Submit Verification'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
