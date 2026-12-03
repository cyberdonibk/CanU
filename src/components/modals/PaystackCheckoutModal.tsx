import { useState } from 'react';
import { CheckCircle2, CreditCard, ExternalLink, Loader2, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { formatNgn, recordVerifiedOrderPayment } from '../../lib/firestoreService.ts';
import type { Order } from '../../types/marketplace.ts';

interface Props {
  order: Order;
  onClose: () => void;
  onSuccess: () => void;
}

export function PaystackCheckoutModal({ order, onClose, onSuccess }: Props) {
  const { user, userPrivate, getIdToken } = useAuth();
  const [initiating, setInitiating] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<{
    txRef: string;
    mode: string;
    checkoutUrl?: string;
  } | null>(null);
  const [referenceInput, setReferenceInput] = useState('');

  const handleInitiate = async () => {
    if (!order.id || !user) return;
    setInitiating(true);
    setError(null);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/v1/payments/initiate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          orderId: order.id,
          amountNgn: order.agreedAmountNgn,
          commissionRatePct: order.commissionRatePct,
          customerEmail: userPrivate?.email || user.email || 'customer@canyou.app',
          customerName: order.customerName,
          title: order.title,
          redirectUrl: window.location.origin,
          idempotencyKey: `pay_${order.id}_${order.agreedAmountNgn}`,
        }),
      });
      const data = (await res.json()) as {
        txRef?: string;
        mode?: string;
        checkoutUrl?: string;
        error?: string;
      };
      if (!res.ok || !data.txRef) {
        throw new Error(data.error || 'Could not start Paystack payment session.');
      }
      setSession({
        txRef: data.txRef,
        mode: data.mode || 'paystack_sandbox_local',
        checkoutUrl: data.checkoutUrl,
      });
      if (data.mode === 'paystack_sandbox_local') {
        setReferenceInput(`PSK_SANDBOX_${Date.now().toString(36).toUpperCase()}`);
      } else {
        setReferenceInput(data.txRef);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment initiation error.');
    } finally {
      setInitiating(false);
    }
  };

  const handleVerify = async () => {
    if (!order.id || !session) return;
    const reference = referenceInput.trim();
    if (!reference) {
      setError('Enter the Paystack transaction reference to verify.');
      return;
    }
    setVerifying(true);
    setError(null);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/v1/payments/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          orderId: order.id,
          txRef: session.txRef,
          reference,
          expectedAmountNgn: order.agreedAmountNgn,
          commissionRatePct: order.commissionRatePct,
        }),
      });
      const data = (await res.json()) as {
        verified?: boolean;
        txRef?: string;
        paystackReference?: string;
        verifiedAt?: string;
        error?: string;
      };
      if (!res.ok || !data.verified || !data.txRef || !data.paystackReference) {
        throw new Error(data.error || 'Server verification rejected payment.');
      }

      await recordVerifiedOrderPayment(order, {
        txRef: data.txRef,
        paystackReference: data.paystackReference,
        verifiedAt: data.verifiedAt || new Date().toISOString(),
      });
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-emerald-600" />
            <h3 className="font-bold text-slate-900">Escrow Checkout (Paystack)</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
            <div className="text-xs font-medium text-slate-500 uppercase tracking-wide">
              Order Summary
            </div>
            <div className="text-sm font-semibold text-slate-900">{order.title}</div>
            <div className="text-xs text-slate-600">
              Provider: {order.providerName} · {order.deliveryAreaName}
            </div>
            <div className="pt-2 border-t border-slate-200 space-y-1 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Agreed Amount</span>
                <span className="font-mono tabular-nums font-medium text-slate-900">
                  {formatNgn(order.agreedAmountNgn)}
                </span>
              </div>
              <div className="flex justify-between text-slate-500">
                <span>Provider Net ({100 - order.commissionRatePct}%)</span>
                <span className="font-mono tabular-nums">{formatNgn(order.providerNetNgn)}</span>
              </div>
              <div className="flex justify-between text-slate-500">
                <span>Platform Escrow & Protection ({order.commissionRatePct}%)</span>
                <span className="font-mono tabular-nums">{formatNgn(order.commissionAmountNgn)}</span>
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2 text-xs text-slate-600 bg-emerald-50/70 border border-emerald-200/70 rounded-lg p-3">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>
              Payments are verified server-side via Paystack before order confirmation and held until you confirm completion.
            </span>
          </div>

          {error && (
            <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-3">
              {error}
            </div>
          )}

          {!session ? (
            <button
              type="button"
              onClick={() => void handleInitiate()}
              disabled={initiating}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold text-sm transition-colors cursor-pointer"
            >
              {initiating ? <Loader2 className="w-4 h-4 animate-spin" /> : <CreditCard className="w-4 h-4" />}
              {initiating ? 'Creating Paystack Session…' : `Pay ${formatNgn(order.agreedAmountNgn)} with Paystack`}
            </button>
          ) : (
            <div className="space-y-3">
              <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="font-medium text-slate-800">Paystack Session Reference</div>
                <div className="font-mono text-[11px] text-slate-600 mt-0.5 break-all">
                  {session.txRef}
                </div>
              </div>

              {session.checkoutUrl && (
                <a
                  href={session.checkoutUrl}
                  target="_top"
                  rel="noopener noreferrer"
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm transition-colors"
                >
                  <span>Continue to Paystack Checkout</span>
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {session.mode === 'paystack_sandbox_local'
                    ? 'Sandbox Test Payment Reference'
                    : 'Paystack Transaction Reference'}
                </label>
                <input
                  type="text"
                  value={referenceInput}
                  onChange={(e) => setReferenceInput(e.target.value)}
                  placeholder="Enter Paystack reference"
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
              </div>

              <button
                type="button"
                onClick={() => void handleVerify()}
                disabled={verifying}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold text-sm transition-colors cursor-pointer"
              >
                {verifying ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                {verifying ? 'Verifying with Paystack…' : 'Verify & Confirm Order'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
