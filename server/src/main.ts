import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { existsSync } from 'fs';
import { join } from 'path';
import { AppModule } from './app.module';

export const SECURITY_HEADERS: Record<string, string> = {
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy': [
    "default-src 'self'", "script-src 'self' appssdk.zoom.us", "connect-src 'self' wss: https://appssdk.zoom.us",
    "style-src 'self' fonts.googleapis.com", "font-src fonts.gstatic.com", "img-src 'self' data: blob:", "media-src 'self' blob:",
    "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
  ].join('; '),
};

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { cors: { origin: true }, rawBody: true });
  const publicDir = join(__dirname, '..', '..', '..', 'public');
  app.getHttpAdapter().getInstance().disable('x-powered-by');
  // Security headers on every response (OWASP recommendations; ZAP baseline clean).
  app.use((req: any, res: any, next: () => void) => {
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
    res.setHeader('Cache-Control', req.path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-store');
    next();
  });
  app.useStaticAssets(publicDir);
  // SPA fallback: registered before init so it runs before Nest's 404 handler; skips API and socket paths.
  app.use((req: any, res: any, next: () => void) => {
    const index = join(publicDir, 'index.html');
    if (req.method !== 'GET' || req.path.startsWith('/socket.io') || req.path.startsWith('/api') || req.path === '/zoom' || req.path.startsWith('/zoom/') || !existsSync(index)) {
      return next();
    }
    res.sendFile(index);
  });
  await app.init();
  const port = Number(process.env.PORT) || 3000;
  await app.listen(port, '0.0.0.0');
  console.log(`speed-meet server listening on ${port}`);
}
bootstrap();
