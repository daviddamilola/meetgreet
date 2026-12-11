import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createHmac } from 'crypto';
import { ZoomService } from './zoom.service';
import { renderPage } from './pages';

describe('Zoom webhook verification', () => {
  const svc = new ZoomService();
  beforeAll(() => { process.env.ZOOM_WEBHOOK_SECRET = 'tok3n'; });
  afterAll(() => { delete process.env.ZOOM_WEBHOOK_SECRET; });
  const sign = (ts: string, body: string, secret = 'tok3n') => `v0=${createHmac('sha256', secret).update(`v0:${ts}:${body}`).digest('hex')}`;

  it('accepts a correctly signed, fresh request', () => {
    const ts = String(Math.floor(Date.now() / 1000)); const body = '{"event":"app_deauthorized"}';
    expect(svc.verifyWebhook(sign(ts, body), ts, body)).toBe(true);
  });
  it('rejects a wrong secret, a changed body and a stale timestamp', () => {
    const ts = String(Math.floor(Date.now() / 1000)); const body = '{"event":"x"}';
    expect(svc.verifyWebhook(sign(ts, body, 'other'), ts, body)).toBe(false);
    expect(svc.verifyWebhook(sign(ts, body), ts, body + ' ')).toBe(false);
    const old = String(Math.floor(Date.now() / 1000) - 600);
    expect(svc.verifyWebhook(sign(old, body), old, body)).toBe(false);
    expect(svc.verifyWebhook(undefined, ts, body)).toBe(false);
  });
  it('answers the URL validation challenge', () => {
    expect(svc.validationResponse('abc')).toEqual({ plainToken: 'abc', encryptedToken: createHmac('sha256', 'tok3n').update('abc').digest('hex') });
  });
});

describe('legal pages', () => {
  it('renders all four with company details from env', () => {
    process.env.APP_COMPANY = 'Acme Ltd'; process.env.SUPPORT_EMAIL = 'help@acme.test';
    for (const k of ['privacy', 'terms', 'support', 'docs']) {
      const html = renderPage(k, 'https://x.test')!;
      expect(html).toContain('Acme Ltd'); expect(html).toContain('help@acme.test');
    }
    expect(renderPage('docs', '')).toMatch(/Adding the App \(required\)[\s\S]*Usage \(required\)[\s\S]*Removing the App \(required\)/);
    expect(renderPage('privacy', '')).toMatch(/data subject|rights/i);
    expect(renderPage('nope', '')).toBeNull();
    delete process.env.APP_COMPANY; delete process.env.SUPPORT_EMAIL;
  });
});
