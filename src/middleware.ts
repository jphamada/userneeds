import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(req: NextRequest) {
  const basicAuth = req.headers.get('authorization');
  const url = req.nextUrl;

  // Protect all API routes and the main dashboard page
  if (basicAuth) {
    const authValue = basicAuth.split(' ')[1];
    const [user, pwd] = atob(authValue).split(':');

    const expectedUser = process.env.login_user || 'admin';
    const expectedPassword = process.env.login_pass || 'admin';

    if (user === expectedUser && pwd === expectedPassword) {
      return NextResponse.next();
    }
  }

  // Bypass for specific public routes if needed, otherwise protect everything
  // In this case, let's protect the root '/' and any API routes we might want to restrict.
  url.pathname = '/api/basicauth'; // A dummy route to force the WWW-Authenticate response

  return new NextResponse('Auth required', {
    status: 401,
    headers: {
      'WWW-Authenticate': 'Basic realm="Secure Area"',
    },
  });
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public (public files)
     */
    '/((?!_next/static|_next/image|favicon.ico|public).*)',
  ],
};
