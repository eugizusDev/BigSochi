// Single-admin auth primitives. Edge-safe on purpose: this module is imported by
// middleware.ts (which runs before the Node server) AND by server actions, so it
// uses Web Crypto (globalThis.crypto.subtle, present in both runtimes) and reads
// env at call time. It deliberately carries NO 'server-only' guard - that poisons
// the Edge/middleware import - and NO 'next/headers' dependency. It returns only
// booleans and opaque signed tokens, never the secret itself, so it leaks nothing
// even if it were pulled somewhere it should not be.
//
// Model: a shared ADMIN_PASSWORD gates login; AUTH_SECRET signs an HMAC session
// token stored in an httpOnly cookie. Both must be set or auth FAILS CLOSED - a
// blank secret must never mint a valid session.

export const SESSION_COOKIE = 'bigsochi_admin';
// 12 hours. Long enough for an editing session, short enough that a leaked cookie
// expires the same day.
export const SESSION_MAX_AGE_S = 60 * 60 * 12;

const nowS = (): number => Math.floor(Date.now() / 1000);

const adminPassword = (): string | null => process.env.ADMIN_PASSWORD || null;
const authSecret = (): string | null => process.env.AUTH_SECRET || null;

// True only when BOTH secrets are configured. The login route and middleware use
// this to fail closed (refuse all access) rather than silently allow everyone.
export function isAdminConfigured(): boolean {
  return Boolean(adminPassword() && authSecret());
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

async function hmac(secret: string, message: string): Promise<Uint8Array> {
  const key = await hmacKey(secret);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message)));
}

function b64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) {
    s += String.fromCharCode(b);
  }
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlToBytes(input: string): Uint8Array {
  const pad = input.length % 4 === 0 ? '' : '='.repeat(4 - (input.length % 4));
  const raw = atob(input.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    out[i] = raw.charCodeAt(i);
  }
  return out;
}

// Compare two byte arrays in constant time (no early exit on first difference).
function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  let diff = a.length ^ b.length;
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

// Verify a submitted password against ADMIN_PASSWORD. Both sides are HMAC'd to a
// fixed 32-byte digest first, so the constant-time compare never leaks the length
// or a matching prefix of the real password.
export async function verifyPassword(submitted: string): Promise<boolean> {
  const pw = adminPassword();
  const secret = authSecret();
  if (!pw || !secret) {
    return false;
  }
  const [a, b] = await Promise.all([hmac(secret, submitted), hmac(secret, pw)]);
  return bytesEqual(a, b);
}

type SessionPayload = { readonly sub: 'admin'; readonly exp: number };

// Mint a signed session token: base64url(payload).base64url(HMAC(payload)).
// Returns null when unconfigured so a caller can never issue an unsigned session.
export async function createSessionToken(): Promise<string | null> {
  const secret = authSecret();
  if (!secret) {
    return null;
  }
  const payload: SessionPayload = { sub: 'admin', exp: nowS() + SESSION_MAX_AGE_S };
  const body = b64url(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await hmac(secret, body);
  return `${body}.${b64url(sig)}`;
}

// Verify a session token: signature must match AND the payload must be an
// unexpired admin session. Any malformed input returns false rather than throwing
// so a garbage cookie cannot 500 the middleware.
export async function verifySessionToken(token: string | undefined | null): Promise<boolean> {
  const secret = authSecret();
  if (!secret || !token) {
    return false;
  }
  const dot = token.indexOf('.');
  if (dot <= 0) {
    return false;
  }
  const body = token.slice(0, dot);
  const providedSig = token.slice(dot + 1);
  try {
    const expectedSig = await hmac(secret, body);
    if (!bytesEqual(b64urlToBytes(providedSig), expectedSig)) {
      return false;
    }
    const payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(body))) as Partial<SessionPayload>;
    return payload.sub === 'admin' && typeof payload.exp === 'number' && payload.exp > nowS();
  } catch {
    return false;
  }
}
