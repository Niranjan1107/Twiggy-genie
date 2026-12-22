import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { and, eq, gt } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { authTokens, userProfiles, users } from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  CITY_CENTERS,
  hashPassword,
  hashToken,
  normalizeAllergens,
  normalizeDiet,
  verifyPassword,
  type DietType,
} from './guardrails.ts';

export interface AuthenticatedUser {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  authProvider: string;
  isEvalUser: boolean;
}

export interface AuthRequest extends Request {
  authUser?: AuthenticatedUser;
}

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const EVAL_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export async function ensureUserProfile(userId: number, defaults?: {
  fullName?: string;
  city?: string;
  diet?: DietType;
  allergens?: string[];
  budget?: number;
  address?: string;
  onboardingCompleted?: boolean;
}) {
  const city = defaults?.city && CITY_CENTERS[defaults.city] ? defaults.city : 'Bengaluru';
  const center = CITY_CENTERS[city];
  const existing = await db
    .select()
    .from(userProfiles)
    .where(eq(userProfiles.userId, userId))
    .limit(1);

  if (existing.length > 0) {
    return existing[0];
  }

  const inserted = await db
    .insert(userProfiles)
    .values({
      userId,
      fullName: defaults?.fullName ?? '',
      address: defaults?.address ?? '',
      city,
      lat: center.lat,
      lng: center.lng,
      diet: normalizeDiet(defaults?.diet),
      allergens: normalizeAllergens(defaults?.allergens),
      defaultBudget: Math.max(50, Math.min(50000, Math.round(defaults?.budget ?? 500))),
      onboardingCompleted: defaults?.onboardingCompleted ?? false,
      memoryEnabled: true,
    })
    .returning();

  return inserted[0];
}

export async function upsertGoogleUser(input: {
  uid: string;
  email: string;
  displayName?: string;
}): Promise<AuthenticatedUser> {
  const rows = await db
    .insert(users)
    .values({
      uid: input.uid,
      email: input.email.toLowerCase(),
      displayName: input.displayName?.trim() || input.email.split('@')[0] || 'Twiggy Diner',
      authProvider: 'google',
      isEvalUser: false,
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email: input.email.toLowerCase(),
        displayName: input.displayName?.trim() || undefined,
        updatedAt: new Date(),
      },
    })
    .returning();

  const u = rows[0];
  await ensureUserProfile(u.id, { fullName: u.displayName });
  return {
    id: u.id,
    uid: u.uid,
    email: u.email,
    displayName: u.displayName,
    authProvider: u.authProvider,
    isEvalUser: u.isEvalUser,
  };
}

export async function issueOpaqueToken(
  userId: number,
  kind: 'session' | 'eval'
): Promise<{ token: string; expiresAt: Date }> {
  const prefix = kind === 'eval' ? 'tg_eval_' : 'tg_sess_';
  const token = `${prefix}${crypto.randomBytes(32).toString('base64url')}`;
  const tokenHash = hashToken(token);
  const ttl = kind === 'eval' ? EVAL_TTL_MS : SESSION_TTL_MS;
  const expiresAt = new Date(Date.now() + ttl);

  await db.insert(authTokens).values({
    tokenHash,
    userId,
    kind,
    expiresAt,
  });

  return { token, expiresAt };
}

export async function revokeToken(rawToken: string): Promise<void> {
  const tokenHash = hashToken(rawToken);
  await db.delete(authTokens).where(eq(authTokens.tokenHash, tokenHash));
}

export async function createEmailUser(input: {
  email: string;
  password: string;
  displayName?: string;
}): Promise<{ user: AuthenticatedUser; token: string; expiresAt: Date }> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const existing = await db
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  if (existing.length > 0 && !existing[0].isEvalUser) {
    throw new Error('An account with this email already exists. Please sign in.');
  }

  const uid = `local_${crypto.randomBytes(12).toString('hex')}`;
  const displayName = input.displayName?.trim() || normalizedEmail.split('@')[0] || 'Twiggy Diner';
  const passwordHash = hashPassword(input.password);

  const inserted = await db
    .insert(users)
    .values({
      uid,
      email: normalizedEmail,
      passwordHash,
      displayName,
      authProvider: 'email',
      isEvalUser: false,
    })
    .returning();

  const u = inserted[0];
  await ensureUserProfile(u.id, { fullName: displayName, onboardingCompleted: false });
  const { token, expiresAt } = await issueOpaqueToken(u.id, 'session');

  return {
    user: {
      id: u.id,
      uid: u.uid,
      email: u.email,
      displayName: u.displayName,
      authProvider: u.authProvider,
      isEvalUser: false,
    },
    token,
    expiresAt,
  };
}

export async function loginEmailUser(input: {
  email: string;
  password: string;
}): Promise<{ user: AuthenticatedUser; token: string; expiresAt: Date }> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const rows = await db
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  const u = rows[0];
  if (!u || !u.passwordHash || !verifyPassword(input.password, u.passwordHash)) {
    throw new Error('Invalid email or password.');
  }

  await ensureUserProfile(u.id, { fullName: u.displayName });
  const { token, expiresAt } = await issueOpaqueToken(u.id, 'session');

  return {
    user: {
      id: u.id,
      uid: u.uid,
      email: u.email,
      displayName: u.displayName,
      authProvider: u.authProvider,
      isEvalUser: u.isEvalUser,
    },
    token,
    expiresAt,
  };
}

export async function createEvalUserAndToken(input: {
  diet: DietType;
  allergens: string[];
  city: string;
  budget: number;
}): Promise<{ token: string; userId: number; expiresAt: Date }> {
  const idSuffix = crypto.randomBytes(8).toString('hex');
  const uid = `eval_${idSuffix}`;
  const email = `${uid}@eval.twiggygenie.local`;
  const city = CITY_CENTERS[input.city] ? input.city : 'Bengaluru';

  const inserted = await db
    .insert(users)
    .values({
      uid,
      email,
      displayName: `Eval User (${city})`,
      authProvider: 'eval',
      isEvalUser: true,
    })
    .returning();

  const u = inserted[0];
  await ensureUserProfile(u.id, {
    fullName: `Eval User (${city})`,
    address: `Central Hub, ${city}`,
    city,
    diet: normalizeDiet(input.diet),
    allergens: normalizeAllergens(input.allergens),
    budget: input.budget,
    onboardingCompleted: true,
  });

  const { token, expiresAt } = await issueOpaqueToken(u.id, 'eval');
  return { token, userId: u.id, expiresAt };
}

export async function resolveBearerUser(
  authHeader: string | undefined
): Promise<AuthenticatedUser | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return null;
  }

  // 1. Check opaque session/eval tokens first (SHA-256 hashed in DB)
  if (token.startsWith('tg_sess_') || token.startsWith('tg_eval_')) {
    const tokenHash = hashToken(token);
    const rows = await db
      .select({
        id: users.id,
        uid: users.uid,
        email: users.email,
        displayName: users.displayName,
        authProvider: users.authProvider,
        isEvalUser: users.isEvalUser,
      })
      .from(authTokens)
      .innerJoin(users, eq(authTokens.userId, users.id))
      .where(and(eq(authTokens.tokenHash, tokenHash), gt(authTokens.expiresAt, new Date())))
      .limit(1);

    return rows[0] ?? null;
  }

  // 2. Otherwise verify Firebase Google ID token cryptographically
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = decoded.email ?? `${decoded.uid}@google.local`;
    const displayName = decoded.name ?? email.split('@')[0];
    return await upsertGoogleUser({
      uid: decoded.uid,
      email,
      displayName,
    });
  } catch (err) {
    const code = (err as { code?: string })?.code ?? 'unknown';
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`Firebase ID token verification failed (${code}): ${message}`);
    return null;
  }
}

export async function requireAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = await resolveBearerUser(req.headers.authorization);
    if (!user) {
      res.status(401).json({ error: 'Authentication required. Provide a valid Bearer token.' });
      return;
    }
    req.authUser = user;
    next();
  } catch (err) {
    console.error('Auth verification failed:', err);
    res.status(401).json({ error: 'Authentication failed.' });
  }
}

export async function optionalAuth(
  req: AuthRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = await resolveBearerUser(req.headers.authorization);
    if (user) {
      req.authUser = user;
    }
  } catch {
    // Ignore invalid optional tokens
  }
  next();
}
