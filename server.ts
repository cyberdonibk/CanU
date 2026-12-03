import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { inferRequestIntent, rankProvidersForRequest } from './src/lib/matching.ts';
import { requireAuth } from './src/server/middleware/auth.ts';
import { createRateLimiter, securityHeaders } from './src/server/middleware/security.ts';
import { openApiSpec } from './src/server/modules/openapi.ts';
import { createPaymentsRouter, createWebhookRouter } from './src/server/modules/payments.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const inferSchema = z.object({
  text: z.string().min(2).max(1200),
  categories: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      kind: z.enum(['product', 'service', 'errand', 'custom']),
      commissionRatePct: z.number(),
      keywords: z.array(z.string()),
      isActive: z.boolean(),
    })
  ),
});

const rankSchema = z.object({
  categoryId: z.string().min(1),
  requestType: z.enum(['product', 'service', 'errand', 'custom']),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  providers: z.array(z.any()),
});

export async function createApp(httpServer?: http.Server) {
  const app = express();
  app.set('trust proxy', true);
  app.use(securityHeaders);
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );

  const apiLimiter = createRateLimiter(60_000, 120);
  app.use('/api/v1', apiLimiter);

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'canyou-api',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/v1/openapi.json', (_req, res) => {
    res.json(openApiSpec);
  });

  app.post('/api/v1/matching/infer', (req, res) => {
    const parsed = inferSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid inference request payload' });
      return;
    }
    const intent = inferRequestIntent(parsed.data.text, parsed.data.categories);
    res.json(intent);
  });

  app.post('/api/v1/matching/rank', requireAuth, (req, res) => {
    const parsed = rankSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid matching payload' });
      return;
    }
    const ranked = rankProvidersForRequest(
      {
        categoryId: parsed.data.categoryId,
        requestType: parsed.data.requestType,
        lat: parsed.data.lat,
        lng: parsed.data.lng,
      },
      parsed.data.providers
    );
    res.json({ matches: ranked });
  });

  app.use('/api/v1/payments', createPaymentsRouter());
  app.use('/api/v1/webhooks', createWebhookRouter());

  if (process.env.NODE_ENV !== 'production' && !process.env.VITEST) {
    process.env.DISABLE_HMR ??= 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        allowedHosts: true,
        ws: httpServer ? { server: httpServer } : false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}

if (!process.env.VITEST && process.env.NODE_ENV !== 'test') {
  const port = Number(process.env.PORT || 3000);
  const httpServer = http.createServer();
  createApp(httpServer)
    .then((app) => {
      httpServer.on('request', app);
      httpServer.listen(port, '0.0.0.0', () => {
        console.log(`CanYou server listening on port ${port}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start CanYou server:', err);
      process.exit(1);
    });
}
