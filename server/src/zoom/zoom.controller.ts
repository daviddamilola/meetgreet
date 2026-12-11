import { Controller, Get, Logger, Post, Req, Res } from '@nestjs/common';
import { PAGES, renderPage } from './pages';
import { randomBytes } from 'crypto';
import { existsSync } from 'fs';
import { join } from 'path';
import { ZoomService } from './zoom.service';

const publicDir = join(__dirname, '..', '..', '..', '..', 'public');

const OWASP_HEADERS: Record<string, string> = {
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' appssdk.zoom.us; connect-src 'self'; style-src 'self' 'unsafe-inline' fonts.googleapis.com; font-src fonts.gstatic.com; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'",
};

function parseCookies(header?: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (header || '').split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

@Controller('zoom')
export class ZoomController {
  private log = new Logger('Zoom');
  constructor(private zoom: ZoomService) {}

  @Get('install')
  install(@Res() res: any) {
    if (!this.zoom.isConfigured()) return res.status(503).json({ error: 'Zoom not configured' });
    const state = randomBytes(16).toString('hex');
    const secure = this.zoom.publicUrl.startsWith('https://') ? '; Secure' : '';
    res.setHeader('Set-Cookie', `zoom_state=${state}; HttpOnly; SameSite=Lax; Path=/zoom; Max-Age=600${secure}`);
    res.redirect(this.zoom.authorizeUrl(state));
  }

  @Get('oauth/callback')
  async callback(@Req() req: any, @Res() res: any) {
    try {
      if (!this.zoom.isConfigured()) throw new Error('Zoom not configured');
      const { code, state } = req.query as { code?: string; state?: string };
      const cookie = parseCookies(req.headers.cookie).zoom_state;
      if (!code || typeof code !== 'string') throw new Error('Missing authorization code');
      if (!state || !cookie || state !== cookie) throw new Error('Invalid OAuth state');
      const token = await this.zoom.exchangeCode(code);
      const link = await this.zoom.deeplink(token);
      res.setHeader('Set-Cookie', 'zoom_state=; HttpOnly; SameSite=Lax; Path=/zoom; Max-Age=0');
      res.redirect(link);
    } catch (e: any) {
      this.log.warn(`oauth callback failed: ${e?.message}`);
      res
        .status(400)
        .type('html')
        .send(`<!doctype html><meta charset="utf-8"><title>Zoom install failed</title><body style="font-family:sans-serif;max-width:480px;margin:4em auto"><h1>Zoom install failed</h1><p>${esc(String(e?.message || e))}</p><p><a href="/zoom/install">Try again</a></p></body>`);
    }
  }

  @Get('api/config')
  config() {
    return { configured: this.zoom.isConfigured(), clientId: this.zoom.getClientId() };
  }

  /** Zoom event subscriptions: URL validation challenge and the required app_deauthorized event. */
  @Post('webhook')
  webhook(@Req() req: any, @Res() res: any) {
    const raw: string = typeof req.rawBody === 'string' ? req.rawBody : req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(req.body ?? {});
    if (!this.zoom.webhookSecret) return res.status(503).json({ error: 'ZOOM_WEBHOOK_SECRET not set' });
    if (!this.zoom.verifyWebhook(req.headers['x-zm-signature'], req.headers['x-zm-request-timestamp'], raw)) {
      this.log.warn('webhook signature rejected');
      return res.status(401).json({ error: 'bad signature' });
    }
    const body = req.body ?? {};
    if (body.event === 'endpoint.url_validation') return res.status(200).json(this.zoom.validationResponse(String(body.payload?.plainToken ?? '')));
    if (body.event === 'app_deauthorized') {
      // Nothing to delete: this app stores no user data (names and ids live only in the host's Zoom client while the app is open).
      this.log.log(`app deauthorized by user ${body.payload?.user_id ?? '?'} account ${body.payload?.account_id ?? '?'}`);
    } else {
      this.log.log(`webhook event ${body.event ?? '?'}`);
    }
    return res.status(200).json({ ok: true });
  }

  /** Terms, privacy, support and documentation pages required for Marketplace distribution. */
  @Get(['privacy', 'terms', 'support', 'docs'])
  page(@Req() req: any, @Res() res: any) {
    const key = req.path.replace(/^\/zoom\//, '').replace(/\/$/, '') as keyof typeof PAGES;
    const html = renderPage(key, this.zoom.publicUrl);
    if (!html) return res.status(404).type('text/plain').send('not found');
    for (const [k, v] of Object.entries(OWASP_HEADERS)) res.setHeader(k, v);
    res.type('html').send(html);
  }

  @Get(['', '*'])
  home(@Req() req: any, @Res() res: any) {
    const p: string = req.path;
    if (/^\/zoom\/(install|oauth|api|webhook|privacy|terms|support|docs)(\/|$)/.test(p)) return res.status(404).json({ error: 'Not found' });
    const file = join(publicDir, 'zoom.html');
    if (!existsSync(file)) return res.status(404).type('text/plain').send('zoom app not built');
    const hdr = req.headers['x-zoom-app-context'];
    if (typeof hdr === 'string' && this.zoom.isConfigured()) {
      try {
        const ctx = this.zoom.decryptContext(hdr);
        this.log.log(`zoom context ok uid=${ctx.uid}`);
      } catch {
        this.log.warn('zoom context invalid');
      }
    }
    for (const [k, v] of Object.entries(OWASP_HEADERS)) res.setHeader(k, v);
    res.sendFile(file);
  }
}
