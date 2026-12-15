import { NextRequest, NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';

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

  // Maintenance mode: send visitors to /construction until it is switched off.
  if (!pathname.startsWith('/construction') && isMaintenanceOn()) {
    return NextResponse.redirect(new URL('/construction', request.url));
  }

  // Public pages are cacheable at the edge. Cart/checkout result pages
  // are never cached.
  if (
    !pathname.startsWith('/cart')
    && !pathname.startsWith('/success')
    && !pathname.startsWith('/cancel')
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
