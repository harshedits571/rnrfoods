import { NextResponse, type NextRequest } from 'next/server';

const CSRF_PROTECTED_PREFIXES = ['/api/admin', '/api/scanner/session', '/api/auth/session'];
const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function isCrossSiteRequest(request: NextRequest): boolean {
  const fetchSite = request.headers.get('sec-fetch-site');
  if (fetchSite === 'cross-site') return true;

  const origin = request.headers.get('origin');
  if (origin) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      const expectedHost = (
        request.headers.get('x-forwarded-host') ||
        request.headers.get('host') ||
        request.nextUrl.host
      )
        .split(',')[0]
        .trim()
        .toLowerCase();
      if (expectedHost && originHost !== expectedHost) return true;
    } catch {
      return true;
    }
  }
  return false;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (
    STATE_CHANGING_METHODS.has(request.method) &&
    CSRF_PROTECTED_PREFIXES.some((p) => pathname.startsWith(p)) &&
    isCrossSiteRequest(request)
  ) {
    return NextResponse.json(
      { error: 'Forbidden: cross-origin request rejected' },
      { status: 403 }
    );
  }
  return NextResponse.next({ request });
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
