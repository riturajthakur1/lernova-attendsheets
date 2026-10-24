import { NextRequest, NextResponse } from "next/server";

export function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === '/api/backend' || request.nextUrl.pathname.startsWith('/api/backend/')) {
    const backend = process.env.BACKEND_API_URL;
    const secret = process.env.API_PROXY_SECRET;
    if (!backend || !secret || secret.length < 32) {
      return NextResponse.json({ detail: 'The API connection is not configured.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
    let target: URL;
    try {
      target = new URL(backend);
      if (!['http:', 'https:'].includes(target.protocol) || (process.env.NODE_ENV === 'production' && target.protocol !== 'https:') || target.username || target.password || target.search || target.hash || target.pathname !== '/') throw new Error('Invalid backend');
    } catch {
      return NextResponse.json({ detail: 'The API connection is not configured.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
    target.pathname = request.nextUrl.pathname.slice('/api/backend'.length) || '/';
    target.search = request.nextUrl.search;
    const headers = new Headers();
    for (const name of ['accept', 'content-type', 'content-length', 'cookie', 'authorization', 'origin', 'x-requested-with']) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }
    headers.set('host', target.host);
    headers.set('x-lernova-proxy-key', secret);
    // Vercel overwrites this header at its edge. Never trust it in local deployments.
    if (process.env.VERCEL === '1') {
      const address = request.headers.get('x-vercel-forwarded-for')?.split(',')[0].trim();
      if (address) headers.set('x-lernova-client-ip', address);
    }
    const response = NextResponse.rewrite(target, { request: { headers } });
    response.headers.set('Cache-Control', 'no-store');
    return response;
  }
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const development = process.env.NODE_ENV !== "production";
  const configuredApi = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
  const apiOrigin = configuredApi === '/api/backend' ? '' : new URL(configuredApi).origin;
  const policy = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://*.razorpay.com",
    "font-src 'self' data:",
    `connect-src 'self' ${apiOrigin} https://api.razorpay.com https://lumberjack.razorpay.com${development ? " ws://localhost:* ws://127.0.0.1:*" : ""}`,
    "frame-src https://api.razorpay.com https://checkout.razorpay.com",
    "worker-src 'self' blob:",
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "form-action 'self'",
  ].join("; ");
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|svg|jpg|jpeg|webp|ico|woff2?)$).*)",
  ],
};
