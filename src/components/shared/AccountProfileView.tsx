import { useState } from 'react';
import { Bell, Check, LogOut, MapPin, Smartphone, User } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { formatTimestamp, markNotificationRead } from '../../lib/firestoreService.ts';
import type { AppNotification } from '../../types/marketplace.ts';
import { LocationPickerMap, type PickedLocation } from '../maps/LocationPickerMap.tsx';
import { PWAInstallButton } from '../pwa/PWAInstallButton.tsx';

export function AccountProfileView({
  notifications,
}: {
  notifications: AppNotification[];
}) {
  const {
    user,
    userPublic,
    userPrivate,
    switchMode,
    updateDisplayName,
    updatePrivateLocation,
    signOut,
  } = useAuth();

  const [name, setName] = useState(userPublic?.displayName || '');
  const [phone, setPhone] = useState(userPrivate?.phone || '');
  const [address, setAddress] = useState(userPrivate?.savedAddress || '');
  const [loc, setLoc] = useState<PickedLocation>({
    areaName: userPrivate?.savedAreaName || 'Wuse II, Abuja',
    lat: userPrivate?.lat ?? 9.0765,
    lng: userPrivate?.lng ?? 7.4756,
  });
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  if (!user || !userPublic) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateDisplayName(name);
    await updatePrivateLocation({
      phone,
      savedAddress: address,
      savedAreaName: loc.areaName,
      lat: loc.lat,
      lng: loc.lng,
    });
    setSavedMsg('Profile and saved location updated.');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <section className="lg:col-span-7 space-y-5">
        <form
          onSubmit={(e) => void handleSave(e)}
          className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <User className="w-5 h-5 text-emerald-600" />
              <h2 className="text-base font-bold text-slate-900">Account & Saved Location</h2>
            </div>
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 hover:text-rose-800 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Display Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Private Contact Phone
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+234 800 000 0000"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Delivery Street Address (Private)
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="House/Suite number and street details"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
            />
          </div>

          <div>
            <div className="text-xs font-semibold text-slate-700 mb-2 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-emerald-600" />
              Default Service District
            </div>
            <LocationPickerMap value={loc} onChange={setLoc} heightClass="h-48" />
          </div>

          {savedMsg && (
            <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
              {savedMsg}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-600">Active Mode:</span>
              <button
                type="button"
                onClick={() =>
                  void switchMode(userPublic.activeMode === 'customer' ? 'provider' : 'customer')
                }
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer"
              >
                {userPublic.activeMode === 'customer' ? 'Switch to Provider' : 'Switch to Customer'}
              </button>
            </div>
            <button
              type="submit"
              className="min-h-[42px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
            >
              Save Profile
            </button>
          </div>
        </form>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Smartphone className="w-5 h-5 text-emerald-600 shrink-0" />
            <div>
              <div className="text-sm font-bold text-slate-900">Install CanYou PWA</div>
              <div className="text-xs text-slate-500">
                Add CanYou to your home screen for fast app launch and offline discovery caching.
              </div>
            </div>
          </div>
          <PWAInstallButton />
        </div>
      </section>

      <aside className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Bell className="w-4 h-4 text-emerald-600" />
          <h3 className="text-sm font-bold text-slate-900">
            Notifications ({notifications.filter((n) => !n.isRead).length} unread)
          </h3>
        </div>
        <div className="divide-y divide-slate-100 max-h-[480px] overflow-y-auto">
          {notifications.length === 0 ? (
            <div className="py-6 text-xs text-slate-500 text-center">
              You are all caught up. Updates on offers, orders, and payouts will appear here.
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                className={`py-3 flex items-start justify-between gap-3 ${
                  n.isRead ? 'opacity-70' : ''
                }`}
              >
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-slate-900">{n.title}</div>
                  <div className="text-xs text-slate-600">{n.body}</div>
                  <div className="text-[10px] text-slate-400">{formatTimestamp(n.createdAt)}</div>
                </div>
                {!n.isRead && n.id && (
                  <button
                    type="button"
                    onClick={() => void markNotificationRead(n.id!)}
                    title="Mark as read"
                    className="p-1.5 rounded-lg border border-slate-200 text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}
