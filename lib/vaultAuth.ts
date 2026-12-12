import { createHash, randomBytes } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { getUserByEmail, type AdminAccount } from './auth';

/**
 * Vault single sign-on for the admin panel.
 *
 * Vault is the central identity service for this estate. The site keeps its
 * own `users` table because roles, permissions and passkeys live there — Vault
 * only proves *who* is signing in. A Vault identity is therefore mapped onto an
 * existing account by verified email; nothing is ever auto-created, so an
 * unknown Vault user cannot mint access to the panel.
 */

export const OIDC_STATE_COOKIE = 'admin_oidc_state';
export const OIDC_VERIFIER_COOKIE = 'admin_oidc_verifier';
export const OIDC_RETURN_TO_COOKIE = 'admin_oidc_return_to';
const OIDC_COOKIE_MAX_AGE = 600;

function vaultBaseUrl(): string | null {
  const raw = process.env.VAULT_URL?.trim();
  return raw ? raw.replace(/\/$/, '') : null;
}

export function vaultIsConfigured(): boolean {
  return Boolean(vaultBaseUrl() && process.env.VAULT_CLIENT_ID?.trim());
}

/**
 * Vault is the only way in. Set VAULT_REQUIRE_VAULT=true in the environment;
 * with it on, the login page redirects straight to Vault and every local
 * credential route (password, TOTP, passkey) refuses.
 */
export function vaultIsRequired(): boolean {
  return (process.env.VAULT_REQUIRE_VAULT ?? '').toLowerCase() === 'true' && vaultIsConfigured();
}

/**
 * Only same-origin absolute paths are accepted as a post-login destination, so
 * a crafted `?return_to=` cannot be used as an open redirect.
 */
export function safeReturnTo(value: string | null | undefined): string | null {
  if (!value) return null;
  if (!value.startsWith('/') || value.startsWith('//')) return null;
  if (value.startsWith('/api/')) return null;
  return value;
}

/**
 * The public origin of this app. The same image serves the shop and the panel,
 * so `NEXT_PUBLIC_APP_URL` is the shop hostname and cannot be used here: set
 * VAULT_PUBLIC_ORIGIN to the admin hostname, or fall back to whatever host the
 * request arrived on (correct when nginx forwards the admin Host header).
 */
export function publicBaseUrl(fallbackOrigin?: string): string {
  const configured = process.env.VAULT_PUBLIC_ORIGIN?.trim();
  return (configured || fallbackOrigin || 'https://admin.thebreaksurf.co.uk').replace(/\/$/, '');
}

/** Must match a redirect URI registered against the Vault client, byte for byte. */
export function vaultRedirectUri(fallbackOrigin?: string): string {
  const explicit = process.env.VAULT_CALLBACK_URL?.trim();
  if (explicit) return explicit;
  return `${publicBaseUrl(fallbackOrigin)}/api/auth/vault/callback`;
}

export function vaultAuthorizationUrl(state: string, challenge: string, fallbackOrigin?: string): string {
  const base = vaultBaseUrl();
  if (!base) throw new Error('VAULT_URL is not configured');
  const url = new URL('/oauth/authorize', base);
  url.search = new URLSearchParams({
    client_id: process.env.VAULT_CLIENT_ID!.trim(),
    redirect_uri: vaultRedirectUri(fallbackOrigin),
    response_type: 'code',
    scope: 'openid profile email',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  }).toString();
  return url.toString();
}

export function newState(): string {
  return randomBytes(24).toString('base64url');
}

export function newPkcePair(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

export function oidcCookieOptions(): {
  httpOnly: true;
  sameSite: 'lax';
  secure: boolean;
  path: string;
  maxAge: number;
} {
  return {
    httpOnly: true,
    sameSite: 'lax',
    // Cloudflare terminates TLS, so the browser always sees https.
    secure: vaultRedirectUri().startsWith('https://'),
    path: '/',
    maxAge: OIDC_COOKIE_MAX_AGE,
  };
}

export async function exchangeVaultCode(code: string, verifier: string, fallbackOrigin?: string): Promise<{ id_token?: string } | null> {
  const base = vaultBaseUrl();
  if (!base) return null;
  const response = await fetch(`${base}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: process.env.VAULT_CLIENT_ID!.trim(),
      code,
      redirect_uri: vaultRedirectUri(fallbackOrigin),
      code_verifier: verifier,
    }),
  });
  if (!response.ok) return null;
  return await response.json() as { id_token?: string };
}

export interface VaultIdentity {
  email: string;
  name?: string;
  subject: string;
}

/** Verifies the RS256 id_token against Vault's JWKS, issuer and this client id. */
export async function verifyVaultIdToken(idToken: string): Promise<VaultIdentity | null> {
  const base = vaultBaseUrl();
  const clientId = process.env.VAULT_CLIENT_ID?.trim();
  if (!base || !clientId) return null;
  try {
    const jwks = createRemoteJWKSet(new URL(`${base}/oauth/jwks`));
    const { payload } = await jwtVerify(idToken, jwks, {
      issuer: base,
      audience: clientId,
      algorithms: ['RS256'],
    });
    if (typeof payload.email !== 'string' || typeof payload.sub !== 'string') return null;
    return {
      email: payload.email,
      name: typeof payload.name === 'string' ? payload.name : undefined,
      subject: payload.sub,
    };
  } catch {
    return null;
  }
}

/** An existing admin account for this verified Vault email, or null. */
export async function adminUserForVaultEmail(email: string): Promise<AdminAccount | null> {
  const normalized = email.trim();
  if (!normalized) return null;
  return await getUserByEmail(normalized);
}
