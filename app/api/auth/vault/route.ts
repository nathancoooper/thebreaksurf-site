import { NextRequest, NextResponse } from 'next/server';
import {
  OIDC_RETURN_TO_COOKIE,
  OIDC_STATE_COOKIE,
  OIDC_VERIFIER_COOKIE,
  newPkcePair,
  newState,
  oidcCookieOptions,
  publicBaseUrl,
  safeReturnTo,
  vaultAuthorizationUrl,
  vaultIsConfigured,
} from '@/lib/vaultAuth';

/**
 * Kicks off the Vault authorization-code + PKCE flow.
 *
 * GET /api/auth/vault  ->  307 to Vault's consent screen
 */
export async function GET(req: NextRequest) {
  const origin = publicBaseUrl(req.nextUrl.origin);

  if (!vaultIsConfigured()) {
    return NextResponse.redirect(`${origin}/admin/login?vault=unconfigured`, 307);
  }

  const state = newState();
  const { verifier, challenge } = newPkcePair();

  const response = NextResponse.redirect(vaultAuthorizationUrl(state, challenge, origin), 307);
  response.cookies.set(OIDC_STATE_COOKIE, state, oidcCookieOptions());
  response.cookies.set(OIDC_VERIFIER_COOKIE, verifier, oidcCookieOptions());

  // Where to land afterwards (the page the proxy intercepted), never trusted
  // beyond a same-origin path.
  const returnTo = safeReturnTo(req.nextUrl.searchParams.get('return_to'));
  if (returnTo) {
    response.cookies.set(OIDC_RETURN_TO_COOKIE, returnTo, oidcCookieOptions());
  } else {
    response.cookies.delete(OIDC_RETURN_TO_COOKIE);
  }
  return response;
}
