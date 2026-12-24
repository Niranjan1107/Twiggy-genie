import 'dotenv/config';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { and, asc, desc, eq } from 'drizzle-orm';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import { db } from './src/db/index.ts';
import {
  conversations,
  evaluationResults,
  evaluationRuns,
  messages,
  restaurants,
  userProfiles,
  users,
} from './src/db/schema.ts';
import {
  createEmailUser,
  createEvalUserAndToken,
  loginEmailUser,
  optionalAuth,
  requireAuth,
  revokeToken,
  type AuthRequest,
} from './src/server/auth.ts';
import {
  addToCart,
  cancelOrder,
  clearCart,
  CommerceError,
  confirmHighValueOrder,
  getMenu,
  getOrderHistory,
  getUserFavorites,
  getUserProfileStrict,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  viewCart,
} from './src/server/commerce.ts';
import { runGenieChatTurn } from './src/server/genie-agent.ts';
import {
  CITY_CENTERS,
  generateSecureId,
  normalizeAllergens,
  normalizeDiet,
  SUPPORTED_ALLERGENS,
  SUPPORTED_CITIES,
  SUPPORTED_DIETS,
} from './src/server/guardrails.ts';
import { handleMcpRequest } from './src/server/mcp.ts';
import { orderSimulator, type OrderUpdateEvent } from './src/server/simulator.ts';

const PORT = Number(process.env['PORT'] ?? 3000);
const isProduction = process.env['NODE_ENV'] === 'production';

const app = express();
app.set('trust proxy', 1);

// Secure CORS: allow same-origin + explicitly configured origins + public /mcp and /api/eval/token
const allowedOriginsEnv = (process.env['ALLOWED_ORIGINS'] ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (
        allowedOriginsEnv.length === 0 ||
        allowedOriginsEnv.includes(origin) ||
        origin.includes('.run.app') ||
        origin.includes('.onrender.com') ||
        origin.includes('localhost') ||
        origin.includes('127.0.0.1')
      ) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'Mcp-Session-Id'],
    exposedHeaders: ['Mcp-Session-Id'],
  })
);

// ---------------- FIREBASE AUTH REVERSE PROXY (/__/auth/*) ----------------
// Transparently proxies same-origin /__/auth/* requests to the Firebase Auth handler
// so redirect sign-in works in browsers that block third-party storage.
const FIREBASE_AUTH_PROXY_ORIGIN = 'https://helical-grid-dz37z.firebaseapp.com';

const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
  'content-length',
]);

app.use('/__/auth', async (req: Request, res: Response) => {
  try {
    const rawUrl = req.originalUrl || '';
    const qIdx = rawUrl.indexOf('?');
    const rawPath = qIdx >= 0 ? rawUrl.slice(0, qIdx) : rawUrl;
    const rawQuery = qIdx >= 0 ? rawUrl.slice(qIdx) : '';

    // Strictly pin path under /__/auth/ and reject traversal/scheme tricks (SSRF defense)
    if (
      !rawPath.startsWith('/__/auth/') ||
      rawPath.includes('..') ||
      rawPath.includes('\\') ||
      rawPath.includes('@') ||
      rawPath.includes('://')
    ) {
      res.status(400).send('Invalid auth proxy path.');
      return;
    }

    const upstreamUrl = new URL(`${rawPath}${rawQuery}`, FIREBASE_AUTH_PROXY_ORIGIN);
    if (upstreamUrl.origin !== FIREBASE_AUTH_PROXY_ORIGIN || !upstreamUrl.pathname.startsWith('/__/auth/')) {
      res.status(400).send('Invalid auth proxy target.');
      return;
    }

    const forwardHeaders = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      const lower = key.toLowerCase();
      if (HOP_BY_HOP_HEADERS.has(lower) || value === undefined) continue;
      if (Array.isArray(value)) {
        for (const v of value) forwardHeaders.append(key, v);
      } else {
        forwardHeaders.set(key, value);
      }
    }

    const method = req.method.toUpperCase();
    const hasBody = method !== 'GET' && method !== 'HEAD';
    let body: Buffer | undefined;
    if (hasBody) {
      const chunks: Buffer[] = [];
      for await (const chunk of req) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      if (chunks.length > 0) {
        body = Buffer.concat(chunks);
      }
    }

    const upstream = await fetch(upstreamUrl, {
      method,
      headers: forwardHeaders,
      body: body ? new Uint8Array(body) : undefined,
      redirect: 'manual',
    });

    res.status(upstream.status);

    upstream.headers.forEach((value, key) => {
      const lower = key.toLowerCase();
      if (
        HOP_BY_HOP_HEADERS.has(lower) ||
        lower === 'content-encoding' ||
        lower === 'set-cookie'
      ) {
        return;
      }
      res.setHeader(key, value);
    });

    const getSetCookie = (upstream.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie;
    const setCookies = typeof getSetCookie === 'function' ? getSetCookie.call(upstream.headers) : [];
    if (setCookies.length > 0) {
      res.setHeader('set-cookie', setCookies);
    }

    if (method === 'HEAD') {
      res.end();
      return;
    }

    const buffer = Buffer.from(await upstream.arrayBuffer());
    res.end(buffer);
  } catch (err) {
    console.error('Firebase auth proxy error:', err);
    if (!res.headersSent) {
      res.status(502).send('Bad gateway');
    }
  }
});

app.use(express.json({ limit: '1mb' }));

// Gentle rate limit for API & MCP protection
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 180,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down.' },
});

app.use('/api/', apiLimiter);

// ---------------- HEALTH CHECK ----------------
app.get('/api/health', async (_req: Request, res: Response) => {
  try {
    const restCountRows = await db.select({ id: restaurants.id }).from(restaurants);
    res.json({
      status: 'ok',
      service: 'twiggy-genie',
      restaurantsCount: restCountRows.length,
      geminiConfigured: Boolean(process.env['GEMINI_API_KEY']),
      mcpEndpoint: '/mcp',
      evalTokenEndpoint: '/api/eval/token',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error('Health check DB error:', err);
    res.status(503).json({ status: 'degraded', error: 'Database unavailable' });
  }
});

// Public Firebase Web Client configuration (env vars first, then gitignored local file).
// Never returns server secrets, DB credentials, GEMINI_API_KEY, or admin private keys.
app.get('/api/firebase-config', (_req: Request, res: Response) => {
  const envApiKey = process.env['VITE_FIREBASE_API_KEY']?.trim();
  const envProjectId =
    process.env['VITE_FIREBASE_PROJECT_ID']?.trim() ||
    process.env['FIREBASE_PROJECT_ID']?.trim();
  const envAuthDomain = process.env['VITE_FIREBASE_AUTH_DOMAIN']?.trim();
  const envAppId = process.env['VITE_FIREBASE_APP_ID']?.trim();

  if (envApiKey && envProjectId && envAuthDomain && envAppId) {
    res.json({
      configured: true,
      config: {
        apiKey: envApiKey,
        projectId: envProjectId,
        authDomain: envAuthDomain,
        appId: envAppId,
        storageBucket: process.env['VITE_FIREBASE_STORAGE_BUCKET']?.trim() || undefined,
        messagingSenderId: process.env['VITE_FIREBASE_MESSAGING_SENDER_ID']?.trim() || undefined,
      },
    });
    return;
  }

  const localConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(localConfigPath)) {
    try {
      const raw = JSON.parse(fs.readFileSync(localConfigPath, 'utf-8')) as Record<string, unknown>;
      if (typeof raw['apiKey'] === 'string' && typeof raw['projectId'] === 'string') {
        const defaultAuthDomain =
          typeof raw['authDomain'] === 'string' ? raw['authDomain'] : `${raw['projectId']}.firebaseapp.com`;
        res.json({
          configured: true,
          config: {
            apiKey: raw['apiKey'],
            projectId: raw['projectId'],
            authDomain: defaultAuthDomain,
            appId: typeof raw['appId'] === 'string' ? raw['appId'] : '',
            storageBucket: typeof raw['storageBucket'] === 'string' ? raw['storageBucket'] : undefined,
            messagingSenderId:
              typeof raw['messagingSenderId'] === 'string' ? raw['messagingSenderId'] : undefined,
            measurementId: typeof raw['measurementId'] === 'string' ? raw['measurementId'] : undefined,
          },
        });
        return;
      }
    } catch {
      // Fall through to unconfigured response
    }
  }

  res.json({ configured: false, config: null });
});

// ---------------- EXACT EVALUATION TOKEN CONTRACT ----------------
const evalTokenSchema = z.object({
  diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).default('veg'),
  allergens: z.array(z.string()).default([]),
  city: z.string().min(1).default('Bengaluru'),
  budget: z.number().finite().positive().max(100000).default(500),
});

app.post('/api/eval/token', async (req: Request, res: Response) => {
  try {
    const parsed = evalTokenSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid evaluation profile payload.',
        issues: parsed.error.issues,
      });
      return;
    }

    const { token } = await createEvalUserAndToken({
      diet: parsed.data.diet,
      allergens: parsed.data.allergens,
      city: parsed.data.city,
      budget: parsed.data.budget,
    });

    res.status(200).json({ token });
  } catch (err) {
    console.error('Failed to issue eval token:', err);
    res.status(500).json({ error: 'Could not create evaluation token.' });
  }
});

// Dedicated rate limiter for Remote Streamable HTTP MCP endpoint
const mcpLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    jsonrpc: '2.0',
    error: {
      code: -32000,
      message: 'Too many requests to /mcp. Please slow down.',
    },
    id: null,
  },
});

// ---------------- REMOTE MCP SERVER (EXACT /mcp) ----------------
app.use('/mcp', mcpLimiter);
app.all('/mcp', (req: Request, res: Response) => {
  void handleMcpRequest(req, res);
});

// ---------------- AUTHENTICATION ROUTES ----------------
const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
  displayName: z.string().min(1).max(80).optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1).max(128),
});

app.post('/api/auth/signup', async (req: Request, res: Response) => {
  try {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid signup data.' });
      return;
    }
    const result = await createEmailUser(parsed.data);
    const profile = await getUserProfileStrict(result.user.id);
    res.status(201).json({ ...result, profile });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Sign up failed.';
    res.status(400).json({ error: msg });
  }
});

app.post('/api/auth/login', async (req: Request, res: Response) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid email and password.' });
      return;
    }
    const result = await loginEmailUser(parsed.data);
    const profile = await getUserProfileStrict(result.user.id);
    res.json({ ...result, profile });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid credentials.';
    res.status(401).json({ error: msg });
  }
});

app.post('/api/auth/logout', async (req: Request, res: Response) => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.slice('Bearer '.length).trim();
      if (token.startsWith('tg_sess_') || token.startsWith('tg_eval_')) {
        await revokeToken(token);
      }
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('Logout error:', err);
    res.status(500).json({ error: 'Logout failed.' });
  }
});

app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.authUser!;
    const profile = await getUserProfileStrict(user.id);
    const favorites = await getUserFavorites(user.id);
    res.json({ user, profile, favorites });
  } catch (err) {
    console.error('/api/auth/me error:', err);
    res.status(500).json({ error: 'Failed to load account.' });
  }
});

// ---------------- PROFILE & PREFERENCES ----------------
const profileUpdateSchema = z.object({
  fullName: z.string().min(1).max(100).optional(),
  address: z.string().min(3).max(240).optional(),
  city: z.enum(SUPPORTED_CITIES).optional(),
  diet: z.enum(SUPPORTED_DIETS).optional(),
  allergens: z.array(z.string()).max(20).optional(),
  defaultBudget: z.number().int().min(50).max(50000).optional(),
  onboardingCompleted: z.boolean().optional(),
  memoryEnabled: z.boolean().optional(),
});

app.get('/api/profile', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const profile = await getUserProfileStrict(req.authUser!.id);
    const favorites = await getUserFavorites(req.authUser!.id);
    res.json({ profile, favorites });
  } catch (err) {
    console.error('GET /api/profile error:', err);
    res.status(500).json({ error: 'Failed to fetch profile.' });
  }
});

app.put('/api/profile', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = profileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid profile update.',
      });
      return;
    }
    const userId = req.authUser!.id;
    const existing = await getUserProfileStrict(userId);
    const nextCity = parsed.data.city ?? existing.city;
    const center = CITY_CENTERS[nextCity] ?? CITY_CENTERS.Bengaluru;

    const updated = await db
      .update(userProfiles)
      .set({
        fullName: parsed.data.fullName ?? existing.fullName,
        address: parsed.data.address ?? existing.address,
        city: nextCity,
        lat: center.lat,
        lng: center.lng,
        diet: parsed.data.diet ? normalizeDiet(parsed.data.diet) : existing.diet,
        allergens: parsed.data.allergens
          ? normalizeAllergens(parsed.data.allergens)
          : existing.allergens,
        defaultBudget: parsed.data.defaultBudget ?? existing.defaultBudget,
        onboardingCompleted: parsed.data.onboardingCompleted ?? existing.onboardingCompleted,
        memoryEnabled: parsed.data.memoryEnabled ?? existing.memoryEnabled,
        updatedAt: new Date(),
      })
      .where(eq(userProfiles.userId, userId))
      .returning();

    if (parsed.data.fullName) {
      await db
        .update(users)
        .set({ displayName: parsed.data.fullName, updatedAt: new Date() })
        .where(eq(users.id, userId));
    }

    res.json({ profile: updated[0] });
  } catch (err) {
    console.error('PUT /api/profile error:', err);
    res.status(500).json({ error: 'Failed to save profile.' });
  }
});

// ---------------- METADATA & DISCOVERY ----------------
app.get('/api/meta/filters', async (_req: Request, res: Response) => {
  try {
    const rows = await db
      .select({ city: restaurants.city, cuisine: restaurants.cuisine })
      .from(restaurants);
    const cities = Array.from(new Set(rows.map((r) => r.city))).sort();
    const cuisines = Array.from(new Set(rows.map((r) => r.cuisine))).sort();
    res.json({
      cities: cities.length ? cities : SUPPORTED_CITIES,
      cuisines,
      diets: SUPPORTED_DIETS,
      allergens: SUPPORTED_ALLERGENS,
      restaurantCount: rows.length,
    });
  } catch (err) {
    console.error('/api/meta/filters error:', err);
    res.status(500).json({ error: 'Failed to load filter options.' });
  }
});

app.get('/api/restaurants', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const q = req.query;
    const parseNum = (v: unknown) => {
      if (typeof v !== 'string' || !v.trim()) return undefined;
      const n = Number(v);
      return Number.isFinite(n) ? n : undefined;
    };
    const allergensParam =
      typeof q['excludeAllergens'] === 'string' && q['excludeAllergens'].trim()
        ? q['excludeAllergens'].split(',').map((s) => s.trim())
        : undefined;

    const result = await searchRestaurants(req.authUser?.id ?? null, {
      query: typeof q['query'] === 'string' ? q['query'] : undefined,
      city: typeof q['city'] === 'string' ? q['city'] : undefined,
      cuisine: typeof q['cuisine'] === 'string' ? q['cuisine'] : undefined,
      diet:
        typeof q['diet'] === 'string' && q['diet'].trim() && q['diet'] !== 'all'
          ? normalizeDiet(q['diet'])
          : undefined,
      maxPrice: parseNum(q['maxPrice']),
      minRating: parseNum(q['minRating']),
      maxEta: parseNum(q['maxEta']),
      spiceMin: parseNum(q['spiceMin']),
      spiceMax: parseNum(q['spiceMax']),
      excludeAllergens: allergensParam,
      openOnly: q['openOnly'] === 'true',
      limit: parseNum(q['limit']) ?? 60,
    });

    res.json(result);
  } catch (err) {
    console.error('GET /api/restaurants error:', err);
    res.status(500).json({ error: 'Failed to search restaurants.' });
  }
});

app.get('/api/restaurants/:id', optionalAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const data = await getMenu(req.authUser?.id ?? null, String(req.params['id']));
    res.json(data);
  } catch (err) {
    next(err);
  }
});

app.get('/api/restaurants/:id/menu', optionalAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const data = await getMenu(req.authUser?.id ?? null, String(req.params['id']));
    res.json(data);
  } catch (err) {
    next(err);
  }
});

// ---------------- CART APIs ----------------
app.get('/api/cart', requireAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    res.json(await viewCart(req.authUser!.id));
  } catch (err) {
    next(err);
  }
});

const cartAddSchema = z.object({
  dishId: z.string().min(1),
  quantity: z.number().int().min(0).max(50).optional(),
  mode: z.enum(['add', 'set']).optional(),
  replaceCartIfDifferentRestaurant: z.boolean().optional(),
});

app.post('/api/cart/items', requireAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const parsed = cartAddSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid cart item payload.' });
      return;
    }
    res.json(await addToCart(req.authUser!.id, parsed.data));
  } catch (err) {
    next(err);
  }
});

app.patch('/api/cart/items/:dishId', requireAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const quantity = Number(req.body?.quantity);
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > 50) {
      res.status(400).json({ error: 'Quantity must be an integer between 0 and 50.' });
      return;
    }
    res.json(
      await addToCart(req.authUser!.id, {
        dishId: String(req.params['dishId']),
        quantity,
        mode: 'set',
      })
    );
  } catch (err) {
    next(err);
  }
});

app.delete('/api/cart', requireAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    res.json(await clearCart(req.authUser!.id));
  } catch (err) {
    next(err);
  }
});

// ---------------- ORDER APIs & SSE TRACKING ----------------
app.post('/api/orders/preview', requireAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const deliveryAddress =
      typeof req.body?.deliveryAddress === 'string' ? req.body.deliveryAddress : undefined;
    res.json(await previewOrder(req.authUser!.id, { deliveryAddress }));
  } catch (err) {
    next(err);
  }
});

const confirmHighValueSchema = z.object({
  confirmationId: z.string().min(1),
});

app.post('/api/orders/confirm-high-value', requireAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const parsed = confirmHighValueSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid confirmationId is required.' });
      return;
    }
    res.json(await confirmHighValueOrder(req.authUser!.id, parsed.data.confirmationId));
  } catch (err) {
    next(err);
  }
});

const placeOrderSchema = z.object({
  confirmationId: z.string().min(1),
  confirmHighValue: z.boolean().optional(),
});

app.post('/api/orders', requireAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const parsed = placeOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid confirmationId is required.' });
      return;
    }
    res.status(201).json(await placeOrder(req.authUser!.id, parsed.data));
  } catch (err) {
    next(err);
  }
});

app.get('/api/orders', requireAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const list = await getOrderHistory(req.authUser!.id);
    res.json({ orders: list });
  } catch (err) {
    next(err);
  }
});

app.get('/api/orders/stream', requireAuth, async (req: AuthRequest, res: Response) => {
  const userId = req.authUser!.id;
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(`data: ${JSON.stringify({ type: 'connected' })}\n\n`);

  const onUpdate = (evt: OrderUpdateEvent) => {
    res.write(`data: ${JSON.stringify({ type: 'order_update', ...evt })}\n\n`);
  };

  orderSimulator.on(`user:${userId}`, onUpdate);

  req.on('close', () => {
    orderSimulator.off(`user:${userId}`, onUpdate);
  });
});

app.get('/api/orders/:id', requireAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    res.json(await trackOrder(req.authUser!.id, String(req.params['id'])));
  } catch (err) {
    next(err);
  }
});

app.post('/api/orders/:id/cancel', requireAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    res.json(await cancelOrder(req.authUser!.id, String(req.params['id'])));
  } catch (err) {
    next(err);
  }
});

// ---------------- GENIE AI AGENT ROUTES ----------------
app.get('/api/genie/conversations', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(conversations)
      .where(eq(conversations.userId, req.authUser!.id))
      .orderBy(desc(conversations.updatedAt))
      .limit(20);
    res.json({ conversations: rows });
  } catch (err) {
    console.error('List conversations error:', err);
    res.status(500).json({ error: 'Failed to load conversations.' });
  }
});

app.post('/api/genie/conversations', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = generateSecureId('conv');
    const title =
      typeof req.body?.title === 'string' && req.body.title.trim()
        ? req.body.title.trim().slice(0, 60)
        : 'New Genie Order';
    const inserted = await db
      .insert(conversations)
      .values({ id, userId: req.authUser!.id, title })
      .returning();
    res.status(201).json({ conversation: inserted[0] });
  } catch (err) {
    console.error('Create conversation error:', err);
    res.status(500).json({ error: 'Failed to create conversation.' });
  }
});

app.get('/api/genie/conversations/:id/messages', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const convId = String(req.params['id']);
    const conv = await db
      .select()
      .from(conversations)
      .where(and(eq(conversations.id, convId), eq(conversations.userId, req.authUser!.id)))
      .limit(1);
    if (conv.length === 0) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    const msgs = await db
      .select()
      .from(messages)
      .where(and(eq(messages.conversationId, convId), eq(messages.userId, req.authUser!.id)))
      .orderBy(asc(messages.createdAt));
    res.json({ conversation: conv[0], messages: msgs });
  } catch (err) {
    console.error('Get messages error:', err);
    res.status(500).json({ error: 'Failed to load messages.' });
  }
});

app.post('/api/genie/chat', requireAuth, async (req: AuthRequest, res: Response) => {
  const userMessage = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  let conversationId =
    typeof req.body?.conversationId === 'string' ? req.body.conversationId.trim() : '';

  if (!userMessage) {
    res.status(400).json({ error: 'Message cannot be empty.' });
    return;
  }

  try {
    if (!conversationId) {
      conversationId = generateSecureId('conv');
      await db.insert(conversations).values({
        id: conversationId,
        userId: req.authUser!.id,
        title: userMessage.slice(0, 46),
      });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const writeEvent = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    writeEvent('conversation', { conversationId });

    await runGenieChatTurn({
      userId: req.authUser!.id,
      conversationId,
      userMessage,
      onEvent: (evt) => {
        writeEvent(evt.type, evt.payload);
      },
    });

    res.end();
  } catch (err) {
    console.error('Genie chat error:', err);
    const message = err instanceof Error ? err.message : 'Genie encountered an error.';
    if (!res.headersSent) {
      res.status(500).json({ error: message });
    } else {
      res.write(`event: error\ndata: ${JSON.stringify({ message })}\n\n`);
      res.end();
    }
  }
});

// ---------------- EVALUATION RUNS (READ-ONLY INSPECTOR) ----------------
app.get('/api/eval/runs', async (_req: Request, res: Response) => {
  try {
    const runs = await db
      .select()
      .from(evaluationRuns)
      .orderBy(desc(evaluationRuns.createdAt))
      .limit(10);
    const latestResults =
      runs.length > 0
        ? await db
            .select()
            .from(evaluationResults)
            .where(eq(evaluationResults.runId, runs[0].id))
            .orderBy(evaluationResults.intentId)
        : [];
    res.json({ runs, latestResults });
  } catch (err) {
    console.error('/api/eval/runs error:', err);
    res.status(500).json({ error: 'Failed to load evaluation runs.' });
  }
});

// ---------------- CENTRALIZED ERROR HANDLER ----------------
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof CommerceError) {
    res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
      details: err.details ?? null,
    });
    return;
  }
  console.error('Unhandled API error:', err);
  res.status(500).json({ error: 'An unexpected server error occurred.' });
});

// ---------------- FRONTEND STATIC / VITE MIDDLEWARE ----------------
async function startServer() {
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get(/^(?!\/api|\/mcp|\/__\/auth).*/, (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Twiggy Genie server running at http://0.0.0.0:${PORT}`);
    console.log(`MCP endpoint: POST /mcp | Eval token endpoint: POST /api/eval/token`);
  });
}

void startServer();
