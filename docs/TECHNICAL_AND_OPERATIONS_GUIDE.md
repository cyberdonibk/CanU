# CanYou — Technical, Security & Operations Guide

## 1. Architecture Overview
CanYou (*"Ask. Find. Get it done."*) is a universal, location-based, request-first marketplace Progressive Web App (PWA) built as a unified responsive web application with an integrated administrative portal (`/admin`).

- **Frontend**: React 19 + TypeScript + Tailwind CSS v4 + `vite-plugin-pwa` (Workbox offline shell caching and home-screen installability).
- **Backend API (`server.ts`)**: Express modular monolith serving:
  - `/api/health` — service health check
  - `/api/v1/openapi.json` — OpenAPI 3.1 API specification
  - `/api/v1/matching/infer` & `/api/v1/matching/rank` — rule-based request intent inference and weighted provider scoring
  - `/api/v1/payments/initiate`, `/api/v1/payments/verify`, `/api/v1/payments/refund` — server-side Paystack payment orchestration and admin refunds
  - `/api/v1/webhooks/paystack` — constant-time HMAC-SHA512 `x-paystack-signature` verification and idempotent webhook processing
- **Database & Auth**: Firebase Authentication (Google Sign-In) + Cloud Firestore (`ai-studio-bedfd9ab-eea5-482e-8de0-edf24404f047`) protected by strict schema-validating `firestore.rules`.
- **Geolocation & Mapping**: Google Maps Platform (`@vis.gl/react-google-maps`, `AdvancedMarker`, Places API New `AutocompleteSuggestion`) with two-tier quota fallback (`MapsQuotaBanner` + Abuja district quick-picks).

## 2. Data Model & Security Isolation
Canonical JSON schemas are defined in `/firebase-blueprint.json` and enforced at write-time in `/firestore.rules`:
- `users/{uid}` (public-safe profile, mode switch) & `users/{uid}/private/info` (owner/admin-only PII: email, phone, saved address, coordinates).
- `admins/{uid}` (RBAC role assignments: `super_admin`, `operations_admin`, `finance_admin`, `security_admin`, `support_agent`; bootstrapped owner: `khalilkhalid7620@gmail.com`).
- `providers/{uid}` (individual or business profile, service radius, verification status).
- `categories/{categoryId}`, `listings/{listingId}`, `requests/{requestId}`, `requests/{requestId}/offers/{offerId}`, `requests/{requestId}/messages/{messageId}`.
- `orders/{orderId}` & `orders/{orderId}/messages/{messageId}` (state-machine enforced transitions).
- `payments/{paymentId}`, `reviews/{reviewId}` (one review per completed order), `disputes/{disputeId}`, `notifications/{notificationId}`, `audit_logs/{logId}` (append-only), `system_settings/global`.

## 3. Payment Verification & Reconciliation (Paystack)
1. Configure `PAYSTACK_SECRET_KEY` and `PAYSTACK_PUBLIC_KEY` in the AI Studio Secrets panel (never in client code).
2. Configure your Paystack dashboard webhook URL to `https://<APP_URL>/api/v1/webhooks/paystack` (verified via HMAC-SHA512 `x-paystack-signature` signed with `PAYSTACK_SECRET_KEY`).
3. Customers cannot mark an order `PAID` without first passing server-side verification (`POST /api/v1/payments/verify`), which checks `reference`, `currency === 'NGN'`, `status === 'success'`, and `amount >= agreedAmountNgn * 100` (kobo).
4. Finance admins can export CSV ledgers and process dispute refunds from `/admin` -> **Ledger & Disputes**.

## 4. Operations, Backups & Incident Response
- **Seeding Initial Catalog**: Sign in with the verified Super Admin account (`khalilkhalid7620@gmail.com`), open `/admin` -> **KPI Overview**, and click **Seed Marketplace Catalog** to initialize categories, default system settings, and sample listings.
- **Audit Trail**: Every admin mutation (user suspension, provider verification, RBAC assignment, commission edit, dispute resolution) writes an immutable record to `audit_logs`.
- **Backups**: Enable automated Firestore scheduled exports in Google Cloud Console (`gcloud firestore export`) to a versioned Cloud Storage bucket with retention lock.
- **Incident Response**: In `/admin` -> **Categories & Controls**, enable **Maintenance Mode** to display a platform-wide notice while preserving order visibility, inspect `audit_logs` and `payments`, and rotate compromised Paystack secrets immediately.

## 5. Ownership & Access Register Template
| System / Account | Owner | Access Level | MFA Enabled | Notes |
| --- | --- | --- | --- | --- |
| Firebase & Firestore Project | `khalilkhalid7620@gmail.com` | Project Owner / Super Admin | Required | Primary auth & database |
| Google Maps Platform Key | Project Owner | Restricted Browser Key | Required | Restrict HTTP referrers before prod |
| Paystack Test / Live | Finance Owner | Secret Key | Required | Stored in server Secrets only |
