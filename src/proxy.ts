/**
 * Asks for the password (APP_PASSWORD) before anything in the app opens.
 * On your own computer (npm run dev), with no password set, the app opens without one.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';

const digest = (text: string) => createHash('sha256').update(text).digest();

/** The browser sends "Basic base64(name:password)". Any name is fine, only the password counts. */
function passwordFrom(header: string | null): string {
  if (!header?.startsWith('Basic ')) return '';
  const text = Buffer.from(header.slice(6), 'base64').toString('utf8');
  return text.slice(text.indexOf(':') + 1);
}

export function proxy(request: NextRequest) {
  const password = process.env.APP_PASSWORD ?? '';
  if (!password) {
    // Online, carrier details must never be open to everyone with the link.
    if (process.env.MONGODB_URI && process.env.NODE_ENV !== 'development') {
      return new NextResponse('Set a password first: in Vercel, open Settings, Environment Variables, add APP_PASSWORD, then redeploy.', { status: 503 });
    }
    return NextResponse.next();
  }
  if (!timingSafeEqual(digest(passwordFrom(request.headers.get('authorization'))), digest(password))) {
    return new NextResponse('Password needed.', { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="Dispatch Desk", charset="UTF-8"' } });
  }
  // Another website must not be able to change data with the saved password.
  if (!['GET', 'HEAD'].includes(request.method) && request.headers.get('sec-fetch-site') === 'cross-site') {
    return new NextResponse('Not allowed.', { status: 403 });
  }
  return NextResponse.next();
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] };
