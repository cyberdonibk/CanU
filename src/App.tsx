import { useEffect, useState } from 'react';
import {
  Bell,
  Briefcase,
  Compass,
  Loader2,
  LogIn,
  MessageSquare,
  Package,
  Plus,
  Shield,
  User as UserIcon,
  X,
} from 'lucide-react';
import { AdminDashboardView } from './components/admin/AdminDashboardView.tsx';
import { DiscoverView } from './components/customer/DiscoverView.tsx';
import { RequestsOffersView } from './components/customer/RequestsOffersView.tsx';
import { MapsQuotaBanner } from './components/maps/MapsQuotaBanner.tsx';
import { PaystackCheckoutModal } from './components/modals/PaystackCheckoutModal.tsx';
import { RequestWizardModal } from './components/modals/RequestWizardModal.tsx';
import { ProviderWorkspaceView } from './components/provider/ProviderWorkspaceView.tsx';
import { OfflineIndicator } from './components/pwa/OfflineIndicator.tsx';
import { PWAInstallButton } from './components/pwa/PWAInstallButton.tsx';
import { AccountProfileView } from './components/shared/AccountProfileView.tsx';
import { OrdersView } from './components/shared/OrdersView.tsx';
import { AuthProvider, useAuth } from './contexts/AuthContext.tsx';
import { DEFAULT_CATEGORIES, DEFAULT_SYSTEM_SETTINGS } from './data/seedCatalog.ts';
import {
  createOrderFromListing,
  subscribeActiveListings,
  subscribeCategories,
  subscribeCustomerOrders,
  subscribeCustomerRequests,
  subscribeNotifications,
  subscribeProviderOrders,
  subscribeReviews,
  subscribeSystemSettings,
  subscribeVerifiedProviders,
} from './lib/firestoreService.ts';
import type {
  AppNotification,
  Category,
  CustomerRequest,
  Listing,
  Order,
  ProviderProfile,
  Review,
  SystemSettings,
} from './types/marketplace.ts';

type NavTab = 'discover' | 'requests' | 'orders' | 'provider' | 'account' | 'admin';

function MainShell() {
  const {
    user,
    userPublic,
    userPrivate,
    isAdmin,
    loading,
    authError,
    signInWithGoogle,
    switchMode,
  } = useAuth();

  const [activeTab, setActiveTab] = useState<NavTab>(() =>
    window.location.pathname.startsWith('/admin') ? 'admin' : 'discover'
  );
  const [categories, setCategories] = useState<Category[]>(DEFAULT_CATEGORIES);
  const [systemSettings, setSystemSettings] = useState<SystemSettings>({
    ...DEFAULT_SYSTEM_SETTINGS,
    updatedAt: null,
  });
  const [listings, setListings] = useState<Listing[]>([]);
  const [providers, setProviders] = useState<ProviderProfile[]>([]);
  const [customerRequests, setCustomerRequests] = useState<CustomerRequest[]>([]);
  const [customerOrders, setCustomerOrders] = useState<Order[]>([]);
  const [providerOrders, setProviderOrders] = useState<Order[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);

  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(null);
  const [wizardState, setWizardState] = useState<{
    open: boolean;
    prompt?: string;
    categoryId?: string;
  }>({ open: false });
  const [checkoutOrder, setCheckoutOrder] = useState<Order | null>(null);
  const [showSignInModal, setShowSignInModal] = useState(false);

  const navigateTab = (tab: NavTab) => {
    setActiveTab(tab);
    const targetPath = tab === 'admin' ? '/admin' : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState(null, '', targetPath);
    }
  };

  useEffect(() => {
    const onPopState = () => {
      if (window.location.pathname.startsWith('/admin')) {
        setActiveTab('admin');
      } else {
        setActiveTab((prev) => (prev === 'admin' ? 'discover' : prev));
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const unsubCats = subscribeCategories(setCategories);
    const unsubSettings = subscribeSystemSettings(setSystemSettings);
    const unsubListings = subscribeActiveListings(setListings);
    const unsubProviders = subscribeVerifiedProviders(setProviders);
    const unsubReviews = subscribeReviews(setReviews);
    return () => {
      unsubCats();
      unsubSettings();
      unsubListings();
      unsubProviders();
      unsubReviews();
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setCustomerRequests([]);
      setCustomerOrders([]);
      setProviderOrders([]);
      setNotifications([]);
      return;
    }
    const unsubReqs = subscribeCustomerRequests(user.uid, setCustomerRequests);
    const unsubCustOrders = subscribeCustomerOrders(user.uid, setCustomerOrders);
    const unsubProvOrders = subscribeProviderOrders(user.uid, setProviderOrders);
    const unsubNotifs = subscribeNotifications(user.uid, setNotifications);
    return () => {
      unsubReqs();
      unsubCustOrders();
      unsubProvOrders();
      unsubNotifs();
    };
  }, [user]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const activeMode = userPublic?.activeMode || 'customer';

  const handleOrderListing = async (listing: Listing) => {
    if (!user || !userPublic) {
      setShowSignInModal(true);
      return;
    }
    const cat = categories.find((c) => c.id === listing.categoryId);
    const commissionPct = cat?.commissionRatePct ?? systemSettings.defaultCommissionPct;
    const order = await createOrderFromListing(
      { uid: user.uid, displayName: userPublic.displayName },
      listing,
      userPrivate?.savedAreaName || listing.areaName,
      commissionPct
    );
    setCheckoutOrder(order);
    navigateTab('orders');
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-700">
          <Loader2 className="w-5 h-5 animate-spin text-emerald-600" />
          <span>Loading CanYou Marketplace…</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col pb-20 sm:pb-0">
      <OfflineIndicator />
      <MapsQuotaBanner />

      {(systemSettings.maintenanceMode || systemSettings.announcementBanner) && (
        <div className="bg-slate-900 text-white text-xs font-medium px-4 py-2 text-center">
          {systemSettings.maintenanceMode
            ? 'Scheduled marketplace maintenance in progress. Existing orders remain accessible.'
            : systemSettings.announcementBanner}
        </div>
      )}

      {/* 3-Zone Top Header */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          {/* Left: Brand & Mode Switch */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigateTab('discover')}
              className="flex items-center gap-2 text-left cursor-pointer"
            >
              <span className="w-8 h-8 rounded-lg bg-emerald-600 text-white font-extrabold text-sm flex items-center justify-center">
                CY
              </span>
              <span className="font-display font-extrabold text-lg tracking-tight text-slate-900">
                CanYou
              </span>
            </button>

            {userPublic && (
              <div className="hidden md:flex items-center bg-slate-100 rounded-lg p-0.5 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    void switchMode('customer');
                    if (activeTab === 'provider') navigateTab('discover');
                  }}
                  className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                    activeMode === 'customer'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Customer
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void switchMode('provider');
                    navigateTab('provider');
                  }}
                  className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                    activeMode === 'provider'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Provider
                </button>
              </div>
            )}
          </div>

          {/* Center: Navigation */}
          <nav className="hidden sm:flex items-center gap-1 text-xs font-semibold">
            {(
              [
                ['discover', 'Discover'],
                ['requests', `Requests (${customerRequests.length})`],
                ['orders', `Orders (${activeMode === 'provider' ? providerOrders.length : customerOrders.length})`],
                ['provider', 'Provider Hub'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  if (!user && key !== 'discover') {
                    setShowSignInModal(true);
                    return;
                  }
                  navigateTab(key);
                }}
                className={`px-3 py-2 rounded-lg transition-colors cursor-pointer ${
                  activeTab === key
                    ? 'bg-emerald-50 text-emerald-800'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
            {isAdmin && (
              <button
                type="button"
                onClick={() => navigateTab('admin')}
                className={`px-3 py-2 rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  activeTab === 'admin'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Shield className="w-3.5 h-3.5" />
                Admin
              </button>
            )}
          </nav>

          {/* Right: Actions */}
          <div className="flex items-center gap-2">
            <PWAInstallButton compact />

            {user ? (
              <>
                <button
                  type="button"
                  onClick={() => navigateTab('account')}
                  aria-label="Account and notifications"
                  className={`relative min-h-[40px] px-3 inline-flex items-center gap-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                    activeTab === 'account'
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Bell className="w-4 h-4" />
                  <span className="hidden md:inline max-w-[110px] truncate">
                    {userPublic?.displayName || 'Account'}
                  </span>
                  {unreadCount > 0 && (
                    <span className="w-2 h-2 rounded-full bg-emerald-600" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setWizardState({ open: true })}
                  className="min-h-[40px] px-3.5 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span className="hidden sm:inline">Ask CanYou</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setShowSignInModal(true)}
                className="min-h-[40px] px-4 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>Sign In</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        {userPublic?.status === 'SUSPENDED' && (
          <div className="mb-6 rounded-xl bg-rose-50 border border-rose-200 p-4 text-xs text-rose-900 font-medium">
            Your account is currently suspended. Contact CanYou Operations support for review.
          </div>
        )}

        {activeTab === 'discover' && (
          <DiscoverView
            categories={categories}
            listings={listings}
            providers={providers}
            onOpenRequestWizard={(prompt, categoryId) =>
              setWizardState({ open: true, prompt, categoryId })
            }
            onOrderListing={(listing) => void handleOrderListing(listing)}
            onRequireSignIn={() => setShowSignInModal(true)}
          />
        )}

        {activeTab === 'requests' && user && (
          <RequestsOffersView
            requests={customerRequests}
            providers={providers}
            categories={categories}
            defaultCommissionPct={systemSettings.defaultCommissionPct}
            selectedRequestId={selectedRequestId}
            onSelectRequestId={setSelectedRequestId}
            onOpenRequestWizard={() => setWizardState({ open: true })}
            onOrderCreated={(order) => {
              setCheckoutOrder(order);
              navigateTab('orders');
            }}
          />
        )}

        {activeTab === 'orders' && user && (
          <OrdersView
            orders={activeMode === 'provider' ? providerOrders : customerOrders}
            reviews={reviews}
            role={activeMode}
            onPayOrder={(order) => setCheckoutOrder(order)}
          />
        )}

        {activeTab === 'provider' && user && (
          <ProviderWorkspaceView
            categories={categories}
            providerOrders={providerOrders}
          />
        )}

        {activeTab === 'account' && user && (
          <AccountProfileView notifications={notifications} />
        )}

        {activeTab === 'admin' && (
          <AdminDashboardView systemSettings={systemSettings} />
        )}
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav className="sm:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-slate-200 pb-safe">
        <div className="grid grid-cols-5 h-16">
          {(
            [
              ['discover', 'Discover', Compass],
              ['requests', 'Requests', MessageSquare],
              ['orders', 'Orders', Package],
              ['provider', 'Provider', Briefcase],
              [isAdmin ? 'admin' : 'account', isAdmin ? 'Admin' : 'Account', isAdmin ? Shield : UserIcon],
            ] as const
          ).map(([key, label, Icon]) => {
            const active = activeTab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  if (!user && key !== 'discover') {
                    setShowSignInModal(true);
                    return;
                  }
                  navigateTab(key);
                }}
                className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[11px] font-semibold cursor-pointer ${
                  active ? 'text-emerald-700' : 'text-slate-500'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Request Composer Modal */}
      {wizardState.open && (
        <RequestWizardModal
          categories={categories}
          initialPrompt={wizardState.prompt}
          initialCategoryId={wizardState.categoryId}
          onClose={() => setWizardState({ open: false })}
          onCreated={(requestId) => {
            setWizardState({ open: false });
            setSelectedRequestId(requestId);
            navigateTab('requests');
          }}
        />
      )}

      {/* Paystack Checkout Modal */}
      {checkoutOrder && (
        <PaystackCheckoutModal
          order={checkoutOrder}
          onClose={() => setCheckoutOrder(null)}
          onSuccess={() => {
            setCheckoutOrder(null);
            navigateTab('orders');
          }}
        />
      )}

      {/* Sign-In Modal */}
      {showSignInModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-sm w-full bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Sign in to CanYou</h3>
                <p className="text-xs text-slate-600 mt-1">
                  Post requests, compare local provider quotes, or offer your services with one unified account.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSignInModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {authError && (
              <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-3">
                {authError}
              </div>
            )}
            <button
              type="button"
              onClick={async () => {
                try {
                  await signInWithGoogle();
                  setShowSignInModal(false);
                } catch {
                  // error shown in modal
                }
              }}
              className="w-full min-h-[46px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm transition-colors cursor-pointer"
            >
              Continue with Google
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <MainShell />
    </AuthProvider>
  );
}
