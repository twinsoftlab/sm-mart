import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { NextFunction, Request, Response } from 'express';
import { isDatabaseConfigured, testDatabaseConnection } from './src/server/db.ts';
import { ensureDatabaseReady } from './src/server/migrate.ts';
import { isCloudinaryConfigured } from './src/server/cloudinary.ts';
import {
  attachSession,
  verifyCsrfForCookieAuth,
} from './src/server/security.ts';
import { getCategories, getProducts } from './src/server/repositories/catalogRepo.ts';
import { createAuthRouter } from './src/server/routes/authRoutes.ts';
import { createCatalogRouter } from './src/server/routes/catalogRoutes.ts';
import { createCartRouter } from './src/server/routes/cartRoutes.ts';
import { createOrderRouter } from './src/server/routes/orderRoutes.ts';
import { createLoyaltyAndAccountRouter } from './src/server/routes/loyaltyRoutes.ts';
import { createUploadRouter } from './src/server/routes/uploadRoutes.ts';
import { createAdminRouter } from './src/server/routes/adminRoutes.ts';
import { createAiRouter } from './src/server/routes/aiRoutes.ts';
import { getJazzCashAdapterStatus } from './src/lib/payments.ts';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);

function resolvePublicBaseUrl(req: Request): string {
  if (process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL') {
    return process.env.APP_URL.replace(/\/$/, '');
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`.replace(/\/$/, '');
  }
  const host = req.get('host');
  if (host) {
    const proto = (req.get('x-forwarded-proto') || req.protocol || 'https').split(',')[0].trim();
    return `${proto}://${host}`.replace(/\/$/, '');
  }
  return 'http://localhost:3000';
}

export function createApiApp() {
  const app = express();
  app.set('trust proxy', 1);

  // Security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Production CORS configuration
  app.use((req, res, next) => {
    const origin = req.get('origin');
    if (origin) {
      const allowedOrigins = new Set<string>();
      if (process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL') {
        allowedOrigins.add(process.env.APP_URL.replace(/\/$/, ''));
      }
      if (process.env.VERCEL_URL) {
        allowedOrigins.add(`https://${process.env.VERCEL_URL}`);
      }
      if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
        allowedOrigins.add(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`);
      }
      const host = req.get('host');
      if (host) {
        allowedOrigins.add(`http://${host}`);
        allowedOrigins.add(`https://${host}`);
      }
      if (allowedOrigins.has(origin) || process.env.NODE_ENV !== 'production') {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      }
    }
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    next();
  });

  app.use(express.json({ limit: '4mb' }));
  app.use(attachSession);
  app.use(verifyCsrfForCookieAuth);

  // Healthcheck (does not require DB to be seeded, reports live status)
  app.get('/api/health', async (_req, res) => {
    const dbStatus = await testDatabaseConnection();
    res.status(dbStatus.ok || !isDatabaseConfigured() ? 200 : 503).json({
      ok: dbStatus.ok,
      service: 'sm-mart-api',
      runtime: process.env.VERCEL ? 'vercel' : 'node',
      database: dbStatus.ok
        ? { connected: true, latencyMs: dbStatus.latencyMs }
        : { connected: false, error: dbStatus.error },
      cloudinary: { configured: isCloudinaryConfigured() },
    });
  });

  // Ensure Neon schema migrations & initial seed exist before DB-backed routes
  app.use(['/api', '/sitemap.xml'], async (req, res, next) => {
    if (req.path === '/health' || req.path === '/payments/jazzcash/status') {
      return next();
    }
    if (!isDatabaseConfigured()) {
      return res.status(503).json({
        error: 'DATABASE_URL is not configured. Please connect Neon PostgreSQL.',
      });
    }
    try {
      await ensureDatabaseReady();
      next();
    } catch (err) {
      next(err);
    }
  });

  // SEO Endpoints
  app.get('/robots.txt', (req, res) => {
    const base = resolvePublicBaseUrl(req);
    res
      .type('text/plain')
      .send(
        `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nSitemap: ${base}/sitemap.xml\n`
      );
  });

  app.get('/sitemap.xml', async (req, res, next) => {
    try {
      const base = resolvePublicBaseUrl(req);
      const staticPaths = [
        '/',
        '/shop',
        '/categories',
        '/offers',
        '/daily-deals',
        '/best-sellers',
        '/new-arrivals',
        '/track',
        '/about',
        '/contact',
        '/faq',
        '/privacy-policy',
        '/terms',
        '/refund-policy',
      ];
      const [categories, products] = await Promise.all([getCategories(), getProducts(false)]);
      const catPaths = categories.filter((c) => c.isActive).map((c) => `/category/${c.slug}`);
      const prodPaths = products.filter((p) => p.isActive).map((p) => `/product/${p.slug}`);
      const urls = [...staticPaths, ...catPaths, ...prodPaths]
        .map((u) => `  <url><loc>${base}${u}</loc></url>`)
        .join('\n');
      res
        .type('application/xml')
        .send(
          `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`
        );
    } catch (err) {
      next(err);
    }
  });

  // Future-Ready JazzCash Status Endpoint (Disabled for launch; never requires env credentials)
  app.get('/api/payments/jazzcash/status', (_req, res) => {
    const adapter = getJazzCashAdapterStatus(process.env, process.env.APP_URL || '');
    res.json({
      enabled: adapter.isReady,
      architectureReady: true,
      endpointUrl: adapter.endpointUrl,
    });
  });

  // Modular API Routers
  const { loyaltyRouter, accountRouter } = createLoyaltyAndAccountRouter();
  app.use('/api/auth', createAuthRouter());
  app.use('/api/cart', createCartRouter());
  app.use('/api/orders', createOrderRouter());
  app.use('/api/loyalty', loyaltyRouter);
  app.use('/api/account', accountRouter);
  app.use('/api/upload', createUploadRouter());
  app.use('/api/admin', createAdminRouter());
  app.use('/api/ai', createAiRouter());
  app.use('/api', createCatalogRouter());

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Global Error Handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[SM MART API Error]', err);
    const message =
      process.env.NODE_ENV === 'production'
        ? 'An internal server error occurred.'
        : err instanceof Error
          ? err.message
          : 'Internal server error.';
    res.status(500).json({ error: message });
  });

  return app;
}

async function startServer() {
  const app = createApiApp();

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SM MART server running on http://0.0.0.0:${PORT}`);
  });
}

const isServerlessRuntime = Boolean(
  process.env.VERCEL ||
    process.env.AWS_LAMBDA_FUNCTION_NAME ||
    process.env.NOW_REGION ||
    process.env.SM_MART_SKIP_LISTEN ||
    process.env.NODE_TEST_CONTEXT
);

if (!isServerlessRuntime) {
  void startServer();
}
