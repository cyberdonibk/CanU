import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from '../src/data/seedCatalog.ts';
import {
  calculateDistanceKm,
  inferRequestIntent,
  rankProvidersForRequest,
} from '../src/lib/matching.ts';
import {
  canTransitionOffer,
  canTransitionOrder,
  computeCommissionBreakdown,
} from '../src/lib/orderStateMachine.ts';
import { verifyPaystackWebhookSignature } from '../src/server/modules/payments.ts';
import type { ProviderProfile } from '../src/types/marketplace.ts';
import { createApp } from '../server.ts';

describe('CanYou Matching & Intent Engine', () => {
  it('infers electronics product requests accurately', () => {
    const res = inferRequestIntent('Need a 65W USB-C MacBook charger delivered in Wuse II', DEFAULT_CATEGORIES);
    expect(res.categoryId).toBe('electronics-gadgets');
    expect(res.requestType).toBe('product');
    expect(res.matchedKeywords.length).toBeGreaterThanOrEqual(2);
  });

  it('infers home repair service requests accurately', () => {
    const res = inferRequestIntent('Split air conditioner leak repair and electrician wiring check', DEFAULT_CATEGORIES);
    expect(res.categoryId).toBe('home-repairs');
    expect(res.requestType).toBe('service');
  });

  it('calculates haversine distance and filters out-of-radius or suspended providers', () => {
    const wuse = { lat: 9.0765, lng: 7.4756 };
    const maitama = { lat: 9.0882, lng: 7.4934 };
    const dist = calculateDistanceKm(wuse.lat, wuse.lng, maitama.lat, maitama.lng);
    expect(dist).toBeGreaterThan(1);
    expect(dist).toBeLessThan(5);

    const providers: ProviderProfile[] = [
      {
        uid: 'prov_verified',
        providerType: 'business',
        displayName: 'Apex Tech',
        categoryIds: ['electronics-gadgets'],
        serviceTypes: ['product', 'errand'],
        areaName: 'Maitama',
        lat: 9.0882,
        lng: 7.4934,
        radiusKm: 15,
        isAvailable: true,
        verificationStatus: 'VERIFIED',
        ratingAvg: 4.9,
        completedOrders: 20,
        createdAt: null,
        updatedAt: null,
      },
      {
        uid: 'prov_suspended',
        providerType: 'individual',
        displayName: 'Bad Actor',
        categoryIds: ['electronics-gadgets'],
        serviceTypes: ['product'],
        areaName: 'Wuse II',
        lat: 9.0765,
        lng: 7.4756,
        radiusKm: 15,
        isAvailable: true,
        verificationStatus: 'SUSPENDED',
        ratingAvg: 5,
        completedOrders: 10,
        createdAt: null,
        updatedAt: null,
      },
      {
        uid: 'prov_far',
        providerType: 'business',
        displayName: 'Far Hub',
        categoryIds: ['electronics-gadgets'],
        serviceTypes: ['product'],
        areaName: 'Lagos',
        lat: 6.5244,
        lng: 3.3792,
        radiusKm: 10,
        isAvailable: true,
        verificationStatus: 'VERIFIED',
        ratingAvg: 4.8,
        completedOrders: 30,
        createdAt: null,
        updatedAt: null,
      },
    ];

    const ranked = rankProvidersForRequest(
      {
        categoryId: 'electronics-gadgets',
        requestType: 'product',
        lat: wuse.lat,
        lng: wuse.lng,
      },
      providers
    );

    expect(ranked.map((r) => r.provider.uid)).toEqual(['prov_verified']);
    expect(ranked[0].matchScore).toBeGreaterThan(70);
  });
});

describe('Order State Machine, Commission & Webhook Security', () => {
  it('enforces valid offer and order transitions', () => {
    expect(canTransitionOffer('SUBMITTED', 'COUNTEROFFERED')).toBe(true);
    expect(canTransitionOffer('ACCEPTED', 'REJECTED')).toBe(false);

    expect(canTransitionOrder('PENDING_PAYMENT', 'CONFIRMED')).toBe(true);
    expect(canTransitionOrder('PENDING_PAYMENT', 'COMPLETED')).toBe(false);
    expect(canTransitionOrder('IN_PROGRESS', 'READY_FOR_COMPLETION')).toBe(true);
    expect(canTransitionOrder('COMPLETED', 'CANCELLED')).toBe(false);
  });

  it('computes commission breakdown accurately', () => {
    const b = computeCommissionBreakdown(25000, 10);
    expect(b.agreedAmountNgn).toBe(25000);
    expect(b.commissionAmountNgn).toBe(2500);
    expect(b.providerNetNgn).toBe(22500);
  });

  it('validates Paystack HMAC-SHA512 x-paystack-signature in constant time', () => {
    const payload = JSON.stringify({ event: 'charge.success', data: { reference: 'CY-PSK-123' } });
    const secret = 'sk_test_secret_123';
    const validSig = crypto.createHmac('sha512', secret).update(payload).digest('hex');

    expect(verifyPaystackWebhookSignature(payload, validSig, secret)).toBe(true);
    expect(verifyPaystackWebhookSignature(payload, '0'.repeat(validSig.length), secret)).toBe(false);
    expect(verifyPaystackWebhookSignature(payload, undefined, secret)).toBe(false);
  });
});

describe('Express API Security & Endpoint Integration', () => {
  let baseUrl = '';
  let server: ReturnType<Awaited<ReturnType<typeof createApp>>['listen']>;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    const app = await createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('returns health and OpenAPI 3.1 spec', async () => {
    const health = await fetch(`${baseUrl}/api/health`);
    expect(health.status).toBe(200);
    const healthJson = (await health.json()) as { status: string };
    expect(healthJson.status).toBe('ok');

    const openapi = await fetch(`${baseUrl}/api/v1/openapi.json`);
    expect(openapi.status).toBe(200);
    const spec = (await openapi.json()) as { openapi: string };
    expect(spec.openapi).toBe('3.1.0');
  });

  it('infers request intent via POST /api/v1/matching/infer', async () => {
    const res = await fetch(`${baseUrl}/api/v1/matching/infer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: 'Pick up parcel and deliver groceries in Maitama',
        categories: DEFAULT_CATEGORIES,
      }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { requestType: string };
    expect(body.requestType).toBe('errand');
  });

  it('rejects unauthenticated access to protected endpoints and invalid webhook signatures', async () => {
    const rankRes = await fetch(`${baseUrl}/api/v1/matching/rank`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ categoryId: 'home-repairs', requestType: 'service', lat: 9, lng: 7, providers: [] }),
    });
    expect(rankRes.status).toBe(401);

    const verifyRes = await fetch(`${baseUrl}/api/v1/payments/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(verifyRes.status).toBe(401);

    const hookRes = await fetch(`${baseUrl}/api/v1/webhooks/paystack`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-paystack-signature': 'invalid' },
      body: JSON.stringify({ event: 'charge.success' }),
    });
    expect(hookRes.status).toBe(401);
  });
});
