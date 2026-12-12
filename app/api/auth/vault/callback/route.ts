import { NextRequest, NextResponse } from 'next/server';
import { setSessionCookie, signSession } from '@/lib/auth';
import { recordLoginAttempt } from '@/lib/loginAudit';
import {
  OIDC_RETURN_TO_COOKIE,
  OIDC_STATE_COOKIE,
  OIDC_VERIFIER_COOKIE,
  adminUserForVaultEmail,
  exchangeVaultCode,
  publicBaseUrl,
  safeReturnTo,
  verifyVaultIdToken,
  vaultIsConfigured,
} from '@/lib/vaultAuth';

const SESSION_MAX_AGE = 60 * 60 * 24 * 7;

/**
 * Completes the Vault SSO handshake.
 *
 * The state cookie proves the callback belongs to a sign-in this browser
 * started, the PKCE verifier proves it owns the code, and the id_token
 * signature proves the email came from Vault. Only then is the email mapped
 * onto an existing admin account — never created.
 */
export async function GET(req: NextRequest) {
  const origin = publicBaseUrl(req.nextUrl.origin);

  const fail = (reason: string) => {
    const response = NextResponse.redirect(`${origin}/admin/login?vault=error&reason=${encodeURIComponent(reason)}`, 307);
    response.cookies.delete(OIDC_STATE_COOKIE);
    response.cookies.delete(OIDC_VERIFIER_COOKIE);
    response.cookies.delete(OIDC_RETURN_TO_COOKIE);
    return response;
  };

  if (!vaultIsConfigured()) return fail('unconfigured');

  const code = req.nextUrl.searchParams.get('code') ?? '';
  const state = req.nextUrl.searchParams.get('state') ?? '';
  const savedState = req.cookies.get(OIDC_STATE_COOKIE)?.value;
  const verifier = req.cookies.get(OIDC_VERIFIER_COOKIE)?.value;

  if (!code || !state || !savedState || state !== savedState || !verifier) return fail('state');

  const tokens = await exchangeVaultCode(code, verifier, origin).catch(() => null);
  const identity = tokens?.id_token ? await verifyVaultIdToken(tokens.id_token) : null;
  if (!identity) return fail('identity');

  const user = await adminUserForVaultEmail(identity.email);
  if (!user) return fail('no_account');

  await recordLoginAttempt(req, {
    userId: user.id,
    email: user.email,
    outcome: 'success',
  }).catch(error => console.error('[login audit] failed:', error));

  const token = await signSession({ sub: user.id, via: 'vault' }, '7d');
  const returnTo = safeReturnTo(req.cookies.get(OIDC_RETURN_TO_COOKIE)?.value) ?? '/admin';
  const response = NextResponse.redirect(`${origin}${returnTo}`, 307);
  response.cookies.delete(OIDC_STATE_COOKIE);
  response.cookies.delete(OIDC_VERIFIER_COOKIE);
  response.cookies.delete(OIDC_RETURN_TO_COOKIE);
  setSessionCookie(response, token, SESSION_MAX_AGE);
  return response;
}
