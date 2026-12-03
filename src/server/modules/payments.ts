import crypto from 'node:crypto';
import { type Request, Router } from 'express';
import { z } from 'zod';
import { computeCommissionBreakdown } from '../../lib/orderStateMachine.ts';
import { type AuthRequest, requireAuth, requireVerifiedAdmin } from '../middleware/auth.ts';

const initiateSchema = z.object({
  orderId: z.string().min(2).max(128),
  amountNgn: z.number().positive().max(100_000_000),
  commissionRatePct: z.number().min(0).max(50).default(10),
  customerEmail: z.string().email().max(160),
  customerName: z.string().min(1).max(100),
  title: z.string().min(2).max(140),
  redirectUrl: z.string().url().optional(),
  idempotencyKey: z.string().min(6).max(128).optional(),
});

const verifySchema = z.object({
  orderId: z.string().min(2).max(128),
  txRef: z.string().min(4).max(128),
  reference: z.string().min(2).max(128),
  expectedAmountNgn: z.number().positive().max(100_000_000),
  commissionRatePct: z.number().min(0).max(50).default(10),
});

const refundSchema = z.object({
  paystackReference: z.string().min(2).max(128),
  amountNgn: z.number().positive().max(100_000_000),
  reason: z.string().min(3).max(240),
});

interface LedgerEntry {
  txRef: string;
  orderId: string;
  userId: string;
  expectedAmountNgn: number;
  commissionRatePct: number;
  status: 'INITIATED' | 'VERIFIED' | 'FAILED' | 'REFUNDED';
  paystackReference?: string;
  verifiedAt?: string;
}

// In-memory idempotency and verification ledger for current server runtime
const paymentLedger = new Map<string, LedgerEntry>();
const idempotencyCache = new Map<string, { txRef: string; checkoutUrl?: string; accessCode?: string; mode: string }>();

export function verifyPaystackWebhookSignature(
  rawBody: Buffer | string | undefined,
  signatureHeader: string | undefined,
  configuredSecretKey: string | undefined
): boolean {
  if (!rawBody || !signatureHeader || !configuredSecretKey) {
    return false;
  }
  const expectedHex = crypto
    .createHmac('sha512', configuredSecretKey)
    .update(rawBody)
    .digest('hex');

  const a = Buffer.from(signatureHeader.trim().toLowerCase(), 'utf8');
  const b = Buffer.from(expectedHex.toLowerCase(), 'utf8');
  if (a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

export function createPaymentsRouter(): Router {
  const router = Router();

  router.post('/initiate', requireAuth, async (req: AuthRequest, res) => {
    const parsed = initiateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payment initiation request', details: parsed.error.flatten() });
      return;
    }

    const { orderId, amountNgn, commissionRatePct, customerEmail, customerName, title, redirectUrl, idempotencyKey } =
      parsed.data;

    if (idempotencyKey && idempotencyCache.has(idempotencyKey)) {
      res.json(idempotencyCache.get(idempotencyKey));
      return;
    }

    const txRef = `CY-PSK-${orderId.slice(0, 10)}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const breakdown = computeCommissionBreakdown(amountNgn, commissionRatePct);

    paymentLedger.set(txRef, {
      txRef,
      orderId,
      userId: req.user!.uid,
      expectedAmountNgn: breakdown.agreedAmountNgn,
      commissionRatePct: breakdown.commissionRatePct,
      status: 'INITIATED',
    });

    const paystackSecretKey = process.env.PAYSTACK_SECRET_KEY?.trim();
    if (paystackSecretKey) {
      try {
        const pskResponse = await fetch('https://api.paystack.co/transaction/initialize', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${paystackSecretKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            email: customerEmail,
            amount: Math.round(breakdown.agreedAmountNgn * 100), // Paystack uses kobo
            currency: 'NGN',
            reference: txRef,
            callback_url: redirectUrl || `${process.env.APP_URL || 'http://localhost:3000'}/?reference=${txRef}`,
            metadata: {
              orderId,
              customerName,
              title,
            },
          }),
        });

        const pskData = (await pskResponse.json()) as {
          status?: boolean;
          message?: string;
          data?: { authorization_url?: string; access_code?: string; reference?: string };
        };

        if (!pskResponse.ok || pskData.status !== true || !pskData.data?.authorization_url) {
          res.status(502).json({
            error: pskData.message || 'Paystack transaction initialization failed.',
          });
          return;
        }

        const payload = {
          txRef: pskData.data.reference || txRef,
          checkoutUrl: pskData.data.authorization_url,
          accessCode: pskData.data.access_code,
          mode: 'paystack_live_sandbox',
          breakdown,
        };
        if (idempotencyKey) idempotencyCache.set(idempotencyKey, payload);
        res.json(payload);
        return;
      } catch {
        res.status(502).json({ error: 'Unable to reach Paystack payment gateway.' });
        return;
      }
    }

    // When PAYSTACK_SECRET_KEY is not configured in Secrets yet, return sandbox session details cleanly
    const sandboxPayload = {
      txRef,
      mode: 'paystack_sandbox_local',
      publicKeyConfigured: Boolean(process.env.PAYSTACK_PUBLIC_KEY?.trim()),
      breakdown,
    };
    if (idempotencyKey) idempotencyCache.set(idempotencyKey, sandboxPayload);
    res.json(sandboxPayload);
  });

  router.post('/verify', requireAuth, async (req: AuthRequest, res) => {
    const parsed = verifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payment verification payload' });
      return;
    }

    const { orderId, txRef, reference, expectedAmountNgn, commissionRatePct } = parsed.data;
    const existing = paymentLedger.get(txRef);
    if (existing && existing.userId !== req.user!.uid) {
      res.status(403).json({ error: 'Forbidden: Transaction does not belong to current user' });
      return;
    }

    const breakdown = computeCommissionBreakdown(expectedAmountNgn, commissionRatePct);
    const paystackSecretKey = process.env.PAYSTACK_SECRET_KEY?.trim();

    if (paystackSecretKey) {
      try {
        const verifyRes = await fetch(
          `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
          {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${paystackSecretKey}`,
            },
          }
        );

        const verifyData = (await verifyRes.json()) as {
          status?: boolean;
          data?: {
            id?: number | string;
            reference?: string;
            amount?: number;
            currency?: string;
            status?: string;
          };
        };

        const expectedKobo = Math.round(breakdown.agreedAmountNgn * 100);
        if (
          !verifyRes.ok ||
          verifyData.status !== true ||
          verifyData.data?.status !== 'success' ||
          verifyData.data?.reference !== txRef ||
          verifyData.data?.currency !== 'NGN' ||
          Number(verifyData.data?.amount ?? 0) < expectedKobo
        ) {
          if (existing) existing.status = 'FAILED';
          res.status(400).json({
            verified: false,
            error: 'Paystack server-side verification rejected transaction.',
          });
          return;
        }

        const verifiedAt = new Date().toISOString();
        const verifiedRef = String(verifyData.data.reference ?? reference);
        paymentLedger.set(txRef, {
          txRef,
          orderId,
          userId: req.user!.uid,
          expectedAmountNgn: breakdown.agreedAmountNgn,
          commissionRatePct: breakdown.commissionRatePct,
          status: 'VERIFIED',
          paystackReference: verifiedRef,
          verifiedAt,
        });

        res.json({
          verified: true,
          mode: 'paystack_api_verified',
          txRef,
          paystackReference: verifiedRef,
          verifiedAt,
          breakdown,
        });
        return;
      } catch {
        res.status(502).json({ error: 'Failed to verify transaction with Paystack.' });
        return;
      }
    }

    // Explicit test-sandbox path when PAYSTACK_SECRET_KEY is not yet configured in Secrets
    if (!reference.startsWith('PSK_SANDBOX_') && reference !== txRef) {
      res.status(400).json({
        verified: false,
        error: 'PAYSTACK_SECRET_KEY is not configured; only PSK_SANDBOX_* test references are accepted in local sandbox mode.',
      });
      return;
    }

    const verifiedAt = new Date().toISOString();
    paymentLedger.set(txRef, {
      txRef,
      orderId,
      userId: req.user!.uid,
      expectedAmountNgn: breakdown.agreedAmountNgn,
      commissionRatePct: breakdown.commissionRatePct,
      status: 'VERIFIED',
      paystackReference: reference,
      verifiedAt,
    });

    res.json({
      verified: true,
      mode: 'paystack_sandbox_local',
      txRef,
      paystackReference: reference,
      verifiedAt,
      breakdown,
    });
  });

  router.post('/refund', requireAuth, requireVerifiedAdmin, async (req: AuthRequest, res) => {
    const parsed = refundSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid refund request' });
      return;
    }

    const { paystackReference, amountNgn, reason } = parsed.data;
    const paystackSecretKey = process.env.PAYSTACK_SECRET_KEY?.trim();

    if (paystackSecretKey) {
      try {
        const refundRes = await fetch('https://api.paystack.co/refund', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${paystackSecretKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            transaction: paystackReference,
            amount: Math.round(amountNgn * 100),
            merchant_note: reason,
          }),
        });
        const refundData = (await refundRes.json()) as { status?: boolean; message?: string };
        if (!refundRes.ok || refundData.status !== true) {
          res.status(502).json({ error: refundData.message || 'Paystack refund failed.' });
          return;
        }
        res.json({ refunded: true, mode: 'paystack_api_refunded', paystackReference, amountNgn });
        return;
      } catch {
        res.status(502).json({ error: 'Unable to reach Paystack refund endpoint.' });
        return;
      }
    }

    res.json({
      refunded: true,
      mode: 'paystack_sandbox_local',
      paystackReference,
      amountNgn,
      reason,
    });
  });

  return router;
}

export function createWebhookRouter(): Router {
  const router = Router();

  router.post('/paystack', async (req: Request & { rawBody?: Buffer }, res) => {
    const signature = req.headers['x-paystack-signature'];
    const headerValue = Array.isArray(signature) ? signature[0] : signature;
    const secretKey = process.env.PAYSTACK_SECRET_KEY?.trim();
    const rawPayload = req.rawBody ?? JSON.stringify(req.body ?? {});

    if (!verifyPaystackWebhookSignature(rawPayload, headerValue, secretKey)) {
      res.status(401).json({ error: 'Unauthorized webhook signature' });
      return;
    }

    const event = req.body as {
      event?: string;
      data?: { id?: number | string; reference?: string; status?: string; amount?: number; currency?: string };
    };

    const reference = event?.data?.reference;

    if (event?.event === 'charge.success' && event?.data?.status === 'success' && reference) {
      const existing = paymentLedger.get(reference);
      if (existing && existing.status === 'VERIFIED') {
        res.status(200).json({ status: 'already_processed' });
        return;
      }

      if (secretKey) {
        try {
          const verifyRes = await fetch(
            `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
            { headers: { Authorization: `Bearer ${secretKey}` } }
          );
          const verifyData = (await verifyRes.json()) as {
            status?: boolean;
            data?: { status?: string; amount?: number; currency?: string; reference?: string };
          };
          if (
            verifyRes.ok &&
            verifyData.status === true &&
            verifyData.data?.status === 'success' &&
            verifyData.data?.reference === reference &&
            existing
          ) {
            existing.status = 'VERIFIED';
            existing.paystackReference = reference;
            existing.verifiedAt = new Date().toISOString();
          }
        } catch {
          // Acknowledge receipt and allow reconciliation retry
        }
      }
    }

    res.status(200).json({ status: 'received' });
  });

  return router;
}
