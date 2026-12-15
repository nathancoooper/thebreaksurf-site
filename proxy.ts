import { NextRequest, NextResponse } from 'next/server';
import { jwtVerify } from 'jose';
import fs from 'node:fs';
import path from 'node:path';

const SESSION_COOKIE = 'tbs-session';
const UNPROTECTED = ['/admin/login', '/admin/setup'];

/**
 * When Vault is the only sign-in, an unauthenticated admin request goes
 * straight to the provider instead of a local login page that no longer
 * accepts credentials. `/admin/login` stays reachable because that is where a
 * failed callback lands — bouncing it back to Vault would hide the reason in a
 * redirect loop.
 */
function vaultRequired(): boolean {
  return (process.env.VAULT_REQUIRE_VAULT ?? '').toLowerCase() === 'true'
    && Boolean(process.env.VAULT_URL?.trim())
    && Boolean(process.env.VAULT_CLIENT_ID?.trim());
}

/**
 * The panel has one canonical hostname. The same image also serves the shop,
 * and the OIDC state/verifier cookies are host-only, so starting the handshake
 * on the shop host would lose them at the callback on the admin host. Send
 * /admin* there first instead.
 */
function canonicalAdminOrigin(): string | null {
  const raw = process.env.VAULT_PUBLIC_ORIGIN?.trim();
  return raw ? raw.replace(/\/$/, '') : null;
}

async function hasValidSession(request: NextRequest): Promise<boolean> {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (!token) return false;
  const s = process.env.ADMIN_JWT_SECRET;
  if (!s) return false;
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(s));
    return !payload.pending2FA;
  } catch {
    return false;
  }
}

function isMaintenanceOn(): boolean {
  try {
    const raw = fs.readFileSync(path.join(process.cwd(), 'data', 'settings.json'), 'utf-8');
    return JSON.parse(raw).maintenanceMode === true;
  } catch {
    return false;
  }
}

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  // Keep the admin panel on its own hostname so the Vault handshake and its
  // host-only cookies never straddle two origins.
  if (pathname.startsWith('/admin')) {
    const canonical = vaultRequired() ? canonicalAdminOrigin() : null;
    const host = request.headers.get('host');
    if (canonical && host && new URL(canonical).host !== host) {
      return NextResponse.redirect(new URL(`${pathname}${request.nextUrl.search}`, canonical));
    }
  }

  // Auth gate for admin routes (login and setup pages are always accessible).
  // The admin service only ever receives admin.thebreaksurf.co.uk traffic
  // from nginx, but the gate stays so direct VPS access is safe too.
  if (pathname.startsWith('/admin') && !UNPROTECTED.includes(pathname)) {
    if (!await hasValidSession(request)) {
      if (vaultRequired()) {
        const target = new URL('/api/auth/vault', request.url);
        target.searchParams.set('return_to', `${pathname}${request.nextUrl.search}`);
        return NextResponse.redirect(target);
      }
      return NextResponse.redirect(new URL('/admin/login', request.url));
    }
  }

  // Maintenance mode: redirect non-admin visitors to /construction unless
  // they have a valid admin session.
  if (!pathname.startsWith('/admin') && !pathname.startsWith('/construction') && isMaintenanceOn()) {
    if (!await hasValidSession(request)) {
      return NextResponse.redirect(new URL('/construction', request.url));
    }
    const res = NextResponse.next();
    res.headers.set('Cache-Control', 'private, no-store');
    return res;
  }

  // Public pages are cacheable at the edge. Cart/checkout result pages
  // and all admin routes are never cached.
  if (
    !pathname.startsWith('/admin')
    && !request.nextUrl.pathname.startsWith('/cart')
    && !request.nextUrl.pathname.startsWith('/success')
    && !request.nextUrl.pathname.startsWith('/cancel')
  ) {
    const response = NextResponse.next();
    response.headers.set('Cache-Control', 'public, s-maxage=3600');
    return response;
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!api|_next|favicon\\.ico|images|luts).*)'],
};
