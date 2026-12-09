import { Controller, Get, Logger, Req, Res } from '@nestjs/common';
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

  @Get(['', '*'])
  home(@Req() req: any, @Res() res: any) {
    const p: string = req.path;
    if (/^\/zoom\/(install|oauth|api)(\/|$)/.test(p)) return res.status(404).json({ error: 'Not found' });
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
