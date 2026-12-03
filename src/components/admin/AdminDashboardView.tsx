import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.tsx';
import {
  adminAssignRole,
  adminResolveDispute,
  adminSaveCategory,
  adminSaveSystemSettings,
  adminSeedCatalogAndSettings,
  adminSetUserStatus,
  adminVerifyProvider,
  fetchAdminSnapshot,
  formatNgn,
  formatTimestamp,
} from '../../lib/firestoreService.ts';
import type {
  AdminRecord,
  AdminRole,
  AuditLog,
  Category,
  CustomerRequest,
  Dispute,
  Listing,
  Order,
  PaymentRecord,
  ProviderProfile,
  SystemSettings,
  UserPublic,
} from '../../types/marketplace.ts';

interface Props {
  systemSettings: SystemSettings;
}

export function AdminDashboardView({ systemSettings }: Props) {
  const { user, userPublic, isAdmin, getIdToken } = useAuth();
  const [tab, setTab] = useState<'overview' | 'users' | 'providers' | 'settings' | 'finance' | 'audit'>('overview');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [data, setData] = useState<{
    users: UserPublic[];
    admins: AdminRecord[];
    providers: ProviderProfile[];
    categories: Category[];
    listings: Listing[];
    requests: CustomerRequest[];
    orders: Order[];
    payments: PaymentRecord[];
    disputes: Dispute[];
    auditLogs: AuditLog[];
  }>({
    users: [],
    admins: [],
    providers: [],
    categories: [],
    listings: [],
    requests: [],
    orders: [],
    payments: [],
    disputes: [],
    auditLogs: [],
  });

  const [userSearch, setUserSearch] = useState('');
  const [commissionDraft, setCommissionDraft] = useState(systemSettings.defaultCommissionPct);
  const [radiusDraft, setRadiusDraft] = useState(systemSettings.matchingRadiusDefaultKm);
  const [bannerDraft, setBannerDraft] = useState(systemSettings.announcementBanner);
  const [maintenanceDraft, setMaintenanceDraft] = useState(systemSettings.maintenanceMode);
  const [resolutionNotes, setResolutionNotes] = useState<Record<string, string>>({});
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    detail: string;
    run: () => Promise<void>;
  } | null>(null);

  useEffect(() => {
    setCommissionDraft(systemSettings.defaultCommissionPct);
    setRadiusDraft(systemSettings.matchingRadiusDefaultKm);
    setBannerDraft(systemSettings.announcementBanner);
    setMaintenanceDraft(systemSettings.maintenanceMode);
  }, [systemSettings]);

  const reload = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const snap = await fetchAdminSnapshot();
      setData(snap);
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const kpis = useMemo(() => {
    const verifiedProviders = data.providers.filter((p) => p.verificationStatus === 'VERIFIED').length;
    const pendingProviders = data.providers.filter((p) => p.verificationStatus === 'PENDING').length;
    const completedOrders = data.orders.filter((o) => o.status === 'COMPLETED');
    const disputedOrders = data.orders.filter((o) => o.status === 'DISPUTED').length;
    const verifiedPayments = data.payments.filter((p) => p.status === 'VERIFIED');
    const grossGmv = verifiedPayments.reduce((sum, p) => sum + p.amountNgn, 0);
    const platformRevenue = verifiedPayments.reduce((sum, p) => sum + p.commissionNgn, 0);
    const pendingPayouts = data.orders
      .filter((o) => o.paymentStatus === 'PAID' && o.status !== 'COMPLETED' && o.status !== 'REFUNDED')
      .reduce((sum, o) => sum + o.providerNetNgn, 0);

    return {
      totalUsers: data.users.length,
      totalProviders: data.providers.length,
      verifiedProviders,
      pendingProviders,
      openRequests: data.requests.filter((r) => r.status === 'OPEN' || r.status === 'IN_NEGOTIATION').length,
      totalOrders: data.orders.length,
      completedCount: completedOrders.length,
      disputedOrders,
      grossGmv,
      platformRevenue,
      pendingPayouts,
    };
  }, [data]);

  if (!isAdmin || !user || !user.email) {
    return (
      <div className="bg-white border border-rose-200 rounded-2xl p-8 text-center space-y-2">
        <ShieldAlert className="w-8 h-8 text-rose-600 mx-auto" />
        <h2 className="text-lg font-bold text-slate-900">Restricted Administrative Portal</h2>
        <p className="text-xs text-slate-600 max-w-md mx-auto">
          Verified CanYou administrator credentials are required to access operations, financial reconciliation, and RBAC settings.
        </p>
      </div>
    );
  }

  const adminActor = {
    uid: user.uid,
    email: user.email,
    displayName: userPublic?.displayName || 'CanYou Admin',
  };

  const exportPaymentsCsv = () => {
    const headers = ['PaymentID', 'OrderID', 'TxRef', 'AmountNGN', 'CommissionNGN', 'ProviderNetNGN', 'Status', 'VerifiedAt'];
    const rows = data.payments.map((p) => [
      p.id || '',
      p.orderId,
      p.txRef,
      String(p.amountNgn),
      String(p.commissionNgn),
      String(p.providerNetNgn),
      p.status,
      p.verifiedAt || '',
    ]);
    const csv = [headers, ...rows].map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `canyou-payments-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredUsers = data.users.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return u.displayName.toLowerCase().includes(q) || u.uid.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-slate-900 text-white rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold text-emerald-400 uppercase tracking-wider">
            Protected Operations & Finance Portal
          </div>
          <h1 className="text-xl font-bold mt-0.5">CanYou Admin Command Center</h1>
          <div className="text-xs text-slate-300 mt-0.5">
            Signed in as {user.email}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/v1/openapi.json"
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[38px] px-3 inline-flex items-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
          >
            <span>API Spec</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <button
            type="button"
            onClick={() => void reload()}
            disabled={loading}
            className="min-h-[38px] px-3 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['overview', 'KPI Overview'],
            ['providers', `Verification Queue (${kpis.pendingProviders})`],
            ['users', `Users & RBAC (${kpis.totalUsers})`],
            ['settings', 'Categories & Controls'],
            ['finance', `Ledger & Disputes (${data.disputes.filter((d) => d.status === 'OPEN').length})`],
            ['audit', `Audit Logs (${data.auditLogs.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === key
                ? 'bg-emerald-600 text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {toast && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-medium text-emerald-900">
          {toast}
        </div>
      )}

      {/* Confirmation Modal */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">{confirmAction.title}</h3>
            <p className="text-xs text-slate-600">{confirmAction.detail}</p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await confirmAction.run();
                    setConfirmAction(null);
                    await reload();
                  } finally {
                    setBusy(false);
                  }
                }}
                className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
              >
                {busy ? 'Applying…' : 'Confirm Action'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* KPI Overview */}
      {tab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              ['Registered Users', String(kpis.totalUsers)],
              ['Verified Providers', `${kpis.verifiedProviders} / ${kpis.totalProviders}`],
              ['Open Requests', String(kpis.openRequests)],
              ['Total Orders', `${kpis.totalOrders} (${kpis.completedCount} done)`],
              ['Gross Verified GMV', formatNgn(kpis.grossGmv)],
              ['Platform Commission', formatNgn(kpis.platformRevenue)],
              ['Pending Provider Escrow', formatNgn(kpis.pendingPayouts)],
              ['Disputed Orders', String(kpis.disputedOrders)],
            ].map(([label, val]) => (
              <div key={label} className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs text-slate-500">{label}</div>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {val}
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <Database className="w-4 h-4 text-emerald-600" />
                Marketplace Catalog Bootstrap
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                Idempotently seeds active service categories, default platform rules, and verified Abuja sample listings for testing.
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await adminSeedCatalogAndSettings(adminActor);
                  setToast('Marketplace categories, system settings, and sample catalog seeded.');
                  await reload();
                } finally {
                  setBusy(false);
                }
              }}
              className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
            >
              {busy ? 'Seeding…' : 'Seed Marketplace Catalog'}
            </button>
          </div>
        </div>
      )}

      {/* Provider Verification Queue */}
      {tab === 'providers' && (
        <div className="space-y-3">
          {data.providers.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-6 text-xs text-slate-500">
              No provider profiles submitted yet.
            </div>
          ) : (
            data.providers.map((p) => (
              <div
                key={p.uid}
                className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-start justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                    <span>{p.businessName || p.displayName}</span>
                    {p.verificationStatus === 'VERIFIED' && (
                      <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    )}
                  </div>
                  <div className="text-xs text-slate-500">
                    Type: {p.providerType} · Status: <strong>{p.verificationStatus}</strong> · {p.areaName} ({p.radiusKm} km)
                  </div>
                  {p.verificationDocNote && (
                    <div className="text-xs text-slate-600 bg-slate-50 border border-slate-100 rounded px-2.5 py-1.5">
                      Docs: {p.verificationDocNote}
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {p.verificationStatus !== 'VERIFIED' && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmAction({
                          title: 'Approve Provider Verification',
                          detail: `Verify "${p.businessName || p.displayName}" so they appear in public discovery and customer matching?`,
                          run: async () => {
                            await adminVerifyProvider(adminActor, p.uid, 'VERIFIED');
                            setToast('Provider verified.');
                          },
                        })
                      }
                      className="min-h-[38px] px-3 inline-flex items-center gap-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Approve
                    </button>
                  )}
                  {p.verificationStatus !== 'REJECTED' && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmAction({
                          title: 'Reject Provider Application',
                          detail: `Mark "${p.businessName || p.displayName}" as REJECTED?`,
                          run: async () => {
                            await adminVerifyProvider(adminActor, p.uid, 'REJECTED');
                            setToast('Provider rejected.');
                          },
                        })
                      }
                      className="min-h-[38px] px-3 inline-flex items-center gap-1 rounded-lg border border-rose-200 text-rose-700 text-xs font-semibold cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Reject
                    </button>
                  )}
                  {p.verificationStatus !== 'SUSPENDED' && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmAction({
                          title: 'Suspend Provider',
                          detail: `Suspend "${p.businessName || p.displayName}" from receiving new matches?`,
                          run: async () => {
                            await adminVerifyProvider(adminActor, p.uid, 'SUSPENDED');
                            setToast('Provider suspended.');
                          },
                        })
                      }
                      className="min-h-[38px] px-3 rounded-lg border border-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                    >
                      Suspend
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Users & RBAC */}
      {tab === 'users' && (
        <div className="space-y-4">
          <input
            type="search"
            value={userSearch}
            onChange={(e) => setUserSearch(e.target.value)}
            placeholder="Search users by name or UID…"
            className="w-full max-w-md px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-xl"
          />
          <div className="space-y-2">
            {filteredUsers.map((u) => {
              const adminEntry = data.admins.find((a) => a.uid === u.uid);
              return (
                <div
                  key={u.uid}
                  className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-bold text-sm text-slate-900">
                      {u.displayName}{' '}
                      <span className="text-xs font-normal text-slate-500">
                        · {u.activeMode} · {u.status}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">{u.uid}</div>
                    {adminEntry?.isActive && (
                      <div className="text-xs text-emerald-700 font-semibold mt-0.5 inline-flex items-center gap-1">
                        <UserCheck className="w-3.5 h-3.5" />
                        Admin Role: {adminEntry.role}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const next = u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
                        setConfirmAction({
                          title: `${next === 'SUSPENDED' ? 'Suspend' : 'Reactivate'} User Account`,
                          detail: `Change ${u.displayName}'s account status to ${next}?`,
                          run: async () => {
                            await adminSetUserStatus(adminActor, u.uid, next);
                            setToast(`User updated to ${next}.`);
                          },
                        });
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      {u.status === 'ACTIVE' ? 'Suspend' : 'Reactivate'}
                    </button>
                    <select
                      value={adminEntry?.isActive ? adminEntry.role : ''}
                      onChange={(e) => {
                        const role = e.target.value as AdminRole | '';
                        if (!role) return;
                        setConfirmAction({
                          title: 'Grant Admin Role',
                          detail: `Assign ${role} access to ${u.displayName}?`,
                          run: async () => {
                            await adminAssignRole(
                              adminActor,
                              u.uid,
                              `${u.uid}@canyou.admin`,
                              role,
                              true
                            );
                            setToast(`Assigned ${role} to ${u.displayName}.`);
                          },
                        });
                      }}
                      className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="">Assign RBAC role…</option>
                      <option value="operations_admin">operations_admin</option>
                      <option value="finance_admin">finance_admin</option>
                      <option value="security_admin">security_admin</option>
                      <option value="support_agent">support_agent</option>
                      <option value="super_admin">super_admin</option>
                    </select>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Categories & System Settings */}
      {tab === 'settings' && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setConfirmAction({
                title: 'Update Platform Controls',
                detail: `Apply default commission ${commissionDraft}%, default radius ${radiusDraft} km, and maintenance mode=${maintenanceDraft}?`,
                run: async () => {
                  await adminSaveSystemSettings(adminActor, {
                    defaultCommissionPct: commissionDraft,
                    matchingRadiusDefaultKm: radiusDraft,
                    announcementBanner: bannerDraft,
                    maintenanceMode: maintenanceDraft,
                  });
                  setToast('System settings updated.');
                },
              });
            }}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <h3 className="text-sm font-bold text-slate-900">Global Marketplace Rules</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Default Commission (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={commissionDraft}
                  onChange={(e) => setCommissionDraft(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Default Matching Radius (km)
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={radiusDraft}
                  onChange={(e) => setRadiusDraft(Number(e.target.value) || 15)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Announcement Banner (Optional)
              </label>
              <input
                type="text"
                maxLength={240}
                value={bannerDraft}
                onChange={(e) => setBannerDraft(e.target.value)}
                placeholder="Broadcast maintenance or promotional notice to all users…"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={maintenanceDraft}
                onChange={(e) => setMaintenanceDraft(e.target.checked)}
                className="rounded border-slate-300"
              />
              Enable Maintenance Mode Banner
            </label>
            <div>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
              >
                Save Global Settings
              </button>
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Category Commission & Visibility</h3>
            <div className="divide-y divide-slate-100">
              {data.categories.map((cat) => (
                <div
                  key={cat.id}
                  className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-bold text-slate-900">{cat.name}</div>
                    <div className="text-slate-500">
                      Kind: {cat.kind} · Commission: {cat.commissionRatePct}% · {cat.isActive ? 'Active' : 'Disabled'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const nextRate = cat.commissionRatePct === 10 ? 12 : 10;
                        await adminSaveCategory(adminActor, {
                          ...cat,
                          commissionRatePct: nextRate,
                        });
                        setToast(`Updated ${cat.name} commission to ${nextRate}%.`);
                        await reload();
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 font-semibold text-slate-700 cursor-pointer"
                    >
                      Toggle 10%/12% Fee
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await adminSaveCategory(adminActor, {
                          ...cat,
                          isActive: !cat.isActive,
                        });
                        await reload();
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 font-semibold text-slate-700 cursor-pointer"
                    >
                      {cat.isActive ? 'Disable' : 'Enable'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Finance & Disputes */}
      {tab === 'finance' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Payment Reconciliation Ledger ({data.payments.length})
              </h3>
              <button
                type="button"
                onClick={exportPaymentsCsv}
                className="min-h-[36px] px-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {data.payments.length === 0 ? (
                <div className="py-4 text-xs text-slate-500">No verified payments recorded yet.</div>
              ) : (
                data.payments.map((p) => (
                  <div
                    key={p.id || p.txRef}
                    className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-mono font-semibold text-slate-900">{p.txRef}</div>
                      <div className="text-slate-500">
                        Order {p.orderId} · Status: {p.status} · Verified {p.verifiedAt || 'Pending'}
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <div className="font-bold text-slate-900">{formatNgn(p.amountNgn)}</div>
                      <div className="text-slate-500">
                        Fee {formatNgn(p.commissionNgn)} · Net {formatNgn(p.providerNetNgn)}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              Dispute Resolution Queue ({data.disputes.length})
            </h3>
            {data.disputes.length === 0 ? (
              <div className="text-xs text-slate-500">No disputes filed.</div>
            ) : (
              data.disputes.map((d) => {
                const payment = data.payments.find((p) => p.orderId === d.orderId);
                const note = resolutionNotes[d.id || ''] || '';
                return (
                  <div key={d.id} className="border border-slate-200 rounded-xl p-4 space-y-2.5 text-xs">
                    <div className="flex justify-between font-bold text-slate-900">
                      <span>Order {d.orderId} · {d.reason}</span>
                      <span className="text-rose-700">{d.status}</span>
                    </div>
                    <p className="text-slate-600">{d.details}</p>
                    {['OPEN', 'UNDER_REVIEW'].includes(d.status) && d.id && (
                      <div className="space-y-2 pt-2 border-t border-slate-100">
                        <input
                          type="text"
                          value={note}
                          onChange={(e) =>
                            setResolutionNotes((prev) => ({ ...prev, [d.id!]: e.target.value }))
                          }
                          placeholder="Enter audit resolution note…"
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                        />
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmAction({
                                title: 'Resolve Dispute with Customer Refund',
                                detail: `Refund order ${d.orderId} via Paystack gateway and mark dispute RESOLVED_REFUND?`,
                                run: async () => {
                                  if (payment?.paystackReference) {
                                    const token = await getIdToken();
                                    await fetch('/api/v1/payments/refund', {
                                      method: 'POST',
                                      headers: {
                                        'Content-Type': 'application/json',
                                        Authorization: `Bearer ${token}`,
                                      },
                                      body: JSON.stringify({
                                        paystackReference: payment.paystackReference,
                                        amountNgn: payment.amountNgn,
                                        reason: note || d.reason,
                                      }),
                                    });
                                  }
                                  await adminResolveDispute(
                                    adminActor,
                                    d,
                                    'RESOLVED_REFUND',
                                    note || 'Approved refund after operations review',
                                    payment
                                  );
                                  setToast('Dispute resolved with refund.');
                                },
                              })
                            }
                            className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-semibold cursor-pointer"
                          >
                            Issue Refund
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmAction({
                                title: 'Release Escrow to Provider',
                                detail: `Close dispute on order ${d.orderId} and mark order COMPLETED?`,
                                run: async () => {
                                  await adminResolveDispute(
                                    adminActor,
                                    d,
                                    'RESOLVED_RELEASE',
                                    note || 'Released escrow to provider after review',
                                    payment
                                  );
                                  setToast('Dispute resolved and order released.');
                                },
                              })
                            }
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
                          >
                            Release to Provider
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Immutable Audit Log */}
      {tab === 'audit' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 text-xs font-bold text-slate-900">
            Immutable Admin Audit Trail
          </div>
          <div className="divide-y divide-slate-100">
            {data.auditLogs.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">No administrative actions logged yet.</div>
            ) : (
              data.auditLogs.map((log) => (
                <div key={log.id} className="px-4 py-3 text-xs space-y-0.5">
                  <div className="flex justify-between font-semibold text-slate-900">
                    <span>{log.action}</span>
                    <span className="text-slate-400">{formatTimestamp(log.createdAt)}</span>
                  </div>
                  <div className="text-slate-600">{log.summary}</div>
                  <div className="text-[11px] font-mono text-slate-400">
                    Actor: {log.actorEmail} · Target: {log.targetType}/{log.targetId}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
