import { useMemo, useState } from 'react';
import { ArrowRight, MapPin, Search, ShieldCheck, ShoppingBag, Sparkles, Star } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { CATEGORY_IMAGES, HERO_BANNER_IMAGE } from '../../data/seedCatalog.ts';
import { formatNgn } from '../../lib/firestoreService.ts';
import { calculateDistanceKm } from '../../lib/matching.ts';
import type { Category, Listing, ProviderProfile } from '../../types/marketplace.ts';

interface Props {
  categories: Category[];
  listings: Listing[];
  providers: ProviderProfile[];
  onOpenRequestWizard: (initialPrompt?: string, categoryId?: string) => void;
  onOrderListing: (listing: Listing) => void;
  onRequireSignIn: () => void;
}

export function DiscoverView({
  categories,
  listings,
  providers,
  onOpenRequestWizard,
  onOrderListing,
  onRequireSignIn,
}: Props) {
  const { user, userPrivate } = useAuth();
  const [promptInput, setPromptInput] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  const userLat = userPrivate?.lat ?? 9.0765;
  const userLng = userPrivate?.lng ?? 7.4756;
  const userArea = userPrivate?.savedAreaName || 'Wuse II, Abuja';

  const filteredListings = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return listings.filter((item) => {
      if (selectedCategory !== 'all' && item.categoryId !== selectedCategory) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.providerName.toLowerCase().includes(q) ||
        item.areaName.toLowerCase().includes(q)
      );
    });
  }, [listings, searchTerm, selectedCategory]);

  const filteredProviders = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return providers
      .filter((p) => {
        if (selectedCategory !== 'all' && !p.categoryIds.includes(selectedCategory)) return false;
        if (!q) return true;
        return (
          (p.businessName || p.displayName).toLowerCase().includes(q) ||
          (p.bio || '').toLowerCase().includes(q) ||
          p.areaName.toLowerCase().includes(q)
        );
      })
      .map((p) => ({
        provider: p,
        distanceKm: calculateDistanceKm(userLat, userLng, p.lat, p.lng),
      }))
      .sort((a, b) => a.distanceKm - b.distanceKm);
  }, [providers, searchTerm, selectedCategory, userLat, userLng]);

  const handleQuickPromptSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireSignIn();
      return;
    }
    onOpenRequestWizard(promptInput.trim());
  };

  return (
    <div className="space-y-8">
      {/* Hero Request-First Entry */}
      <section className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 text-white">
        <img
          src={HERO_BANNER_IMAGE}
          alt="CanYou local marketplace hub"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-30"
        />
        <div className="relative z-10 px-6 py-8 sm:px-10 sm:py-12 max-w-3xl space-y-5">
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300">
            <MapPin className="w-3.5 h-3.5" />
            <span>Serving {userArea} and surrounding districts</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight">
            Ask. Find. Get it done.
          </h1>
          <p className="text-sm sm:text-base text-slate-200 max-w-2xl leading-relaxed">
            Post any product, repair, delivery, or custom task. Nearby verified providers compete with transparent quotes, or order ready-made listings immediately.
          </p>

          <form onSubmit={handleQuickPromptSubmit} className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <div className="relative flex-1">
              <Sparkles className="w-4 h-4 text-emerald-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                placeholder="Ask CanYou: e.g. Fix my split AC in Wuse II or deliver a MacBook charger"
                className="w-full min-h-[48px] pl-10 pr-4 rounded-xl bg-white text-slate-900 placeholder:text-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400"
              />
            </div>
            <button
              type="submit"
              className="min-h-[48px] px-5 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm transition-colors shrink-0 cursor-pointer"
            >
              <span>Ask CanYou</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </section>

      {/* Categories Strip */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">Browse by Category</h2>
          {selectedCategory !== 'all' && (
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
            >
              Show all categories
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {categories.map((cat) => {
            const active = selectedCategory === cat.id;
            const img = CATEGORY_IMAGES[cat.id] || HERO_BANNER_IMAGE;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(active ? 'all' : cat.id)}
                className={`group text-left rounded-xl border overflow-hidden transition-all cursor-pointer ${
                  active
                    ? 'border-emerald-600 ring-2 ring-emerald-600/20 bg-emerald-50/40'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="aspect-[16/10] w-full bg-slate-100 overflow-hidden">
                  <img
                    src={img}
                    alt={cat.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                </div>
                <div className="p-3">
                  <div className="text-xs font-bold text-slate-900 line-clamp-1">{cat.name}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5 capitalize">
                    {cat.kind} · {cat.commissionRatePct}% fee
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Search Bar for Listings & Providers */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-200">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Filter fixed-price listings or verified local providers…"
            className="w-full pl-9 pr-3 py-2.5 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-600"
          />
        </div>
        <button
          type="button"
          onClick={() => (user ? onOpenRequestWizard('', selectedCategory === 'all' ? undefined : selectedCategory) : onRequireSignIn())}
          className="min-h-[42px] px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer"
        >
          Need something custom? Post a Request
        </button>
      </div>

      {/* Fixed-Price Offerings */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">
            Ready-to-Order Fixed Listings ({filteredListings.length})
          </h2>
        </div>

        {filteredListings.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-2">
            <ShoppingBag className="w-6 h-6 text-slate-400 mx-auto" />
            <div className="text-sm font-semibold text-slate-800">
              No active fixed listings match this filter yet
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              CanYou is request-first: post what you need and verified providers nearby will submit tailored offers.
            </p>
            <button
              type="button"
              onClick={() => (user ? onOpenRequestWizard(searchTerm) : onRequireSignIn())}
              className="mt-2 min-h-[40px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
            >
              Ask CanYou Instead
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredListings.map((item) => {
              const dist = calculateDistanceKm(userLat, userLng, item.lat, item.lng);
              const img = item.imageUrl || CATEGORY_IMAGES[item.categoryId] || HERO_BANNER_IMAGE;
              return (
                <article
                  key={item.id}
                  className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between hover:border-slate-300 transition-colors"
                >
                  <div>
                    <div className="aspect-[16/9] bg-slate-100 overflow-hidden">
                      <img
                        src={img}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-4 space-y-2">
                      <div className="text-xs text-slate-500">
                        {item.listingType === 'product' ? 'Product' : 'Service'} · {item.areaName} ·{' '}
                        <span className="font-mono tabular-nums">{dist} km</span>
                      </div>
                      <h3 className="font-bold text-slate-900 text-sm leading-snug">
                        {item.title}
                      </h3>
                      <p className="text-xs text-slate-600 line-clamp-2">{item.description}</p>
                    </div>
                  </div>
                  <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-base font-bold font-mono tabular-nums text-slate-900">
                        {formatNgn(item.priceNgn)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {item.unitLabel} · by {item.providerName}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => (user ? onOrderListing(item) : onRequireSignIn())}
                      className="min-h-[40px] px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      Order Now
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Verified Local Providers */}
      <section className="space-y-3">
        <h2 className="text-base font-bold text-slate-900">
          Verified Local Providers ({filteredProviders.length})
        </h2>
        {filteredProviders.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-xs text-slate-500">
            Verified providers in your area will appear here as they complete verification.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredProviders.map(({ provider, distanceKm }) => (
              <div
                key={provider.uid}
                className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                        <span>{provider.businessName || provider.displayName}</span>
                        <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {provider.providerType === 'business' ? 'Business' : 'Individual'} · {provider.areaName} ·{' '}
                        <span className="font-mono tabular-nums">{distanceKm} km</span>
                      </div>
                    </div>
                    <div className="inline-flex items-center gap-1 text-xs font-semibold font-mono tabular-nums text-slate-800">
                      <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                      {provider.ratingAvg.toFixed(1)}
                    </div>
                  </div>
                  {provider.bio && (
                    <p className="text-xs text-slate-600 line-clamp-2">{provider.bio}</p>
                  )}
                </div>
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className={provider.isAvailable ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                    {provider.isAvailable ? 'Available now' : 'Currently busy'} · {provider.radiusKm} km radius
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      user
                        ? onOpenRequestWizard('', provider.categoryIds[0])
                        : onRequireSignIn()
                    }
                    className="font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
                  >
                    Request Quote
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
