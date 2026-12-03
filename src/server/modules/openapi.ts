export const openApiSpec = {
  openapi: '3.1.0',
  info: {
    title: 'CanYou Marketplace API',
    version: '1.0.0',
    description:
      'REST API for CanYou location-based, request-first marketplace (Matching Engine, Paystack server-controlled payments, webhooks, and health endpoints).',
  },
  paths: {
    '/api/health': {
      get: {
        summary: 'Service health check',
        responses: { '200': { description: 'Healthy service status' } },
      },
    },
    '/api/v1/matching/infer': {
      post: {
        summary: 'Infer request category and intent from natural-language description',
        responses: { '200': { description: 'Inferred category, type, and matched keywords' } },
      },
    },
    '/api/v1/matching/rank': {
      post: {
        summary: 'Rank eligible providers within coverage radius using rule-based matching',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Ordered list of provider matches with distance and reasons' } },
      },
    },
    '/api/v1/payments/initiate': {
      post: {
        summary: 'Initiate idempotent Paystack payment session with server-computed commission',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Transaction reference and Paystack authorization URL or sandbox session' } },
      },
    },
    '/api/v1/payments/verify': {
      post: {
        summary: 'Verify transaction server-side against Paystack API',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Verified settlement record and commission split' } },
      },
    },
    '/api/v1/payments/refund': {
      post: {
        summary: 'Issue verified admin refund via Paystack',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Refund confirmation' } },
      },
    },
    '/api/v1/webhooks/paystack': {
      post: {
        summary: 'Paystack webhook receiver verified via HMAC-SHA512 x-paystack-signature header',
        responses: { '200': { description: 'Webhook acknowledged' }, '401': { description: 'Invalid signature' } },
      },
    },
  },
};
