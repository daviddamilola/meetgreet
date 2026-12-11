import { Injectable } from '@nestjs/common';
import { createDecipheriv, createCipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';

export interface ZoomContext {
  typ?: string;
  aud?: string;
  iss?: string;
  ts?: number;
  exp?: number;
  uid?: string;
  mid?: string;
  entitlements?: unknown;
  [k: string]: unknown;
}

function keyFor(secret: string): Buffer {
  return createHash('sha256').update(secret).digest();
}

/** Scheme: base64 of [ivLen(1B)][iv][aadLen(2B LE)][aad][cipherLen(4B LE)][cipher][tag(16B)], AES-256-GCM. */
export function decryptContextWithSecret(header: string, secret: string): ZoomContext {
  const buf = Buffer.from(header, 'base64');
  let o = 0;
  const ivLen = buf.readUInt8(o); o += 1;
  const iv = buf.subarray(o, o + ivLen); o += ivLen;
  const aadLen = buf.readUInt16LE(o); o += 2;
  const aad = buf.subarray(o, o + aadLen); o += aadLen;
  const cipherLen = buf.readUInt32LE(o); o += 4;
  const cipher = buf.subarray(o, o + cipherLen); o += cipherLen;
  const tag = buf.subarray(o, o + 16);
  if (iv.length !== ivLen || aad.length !== aadLen || cipher.length !== cipherLen || tag.length !== 16) {
    throw new Error('malformed zoom context');
  }
  const d = createDecipheriv('aes-256-gcm', keyFor(secret), iv, { authTagLength: 16 });
  d.setAAD(aad);
  d.setAuthTag(tag);
  const plain = Buffer.concat([d.update(cipher), d.final()]);
  return JSON.parse(plain.toString('utf8'));
}

/** Same scheme, for tests only. */
export function encryptContext(payload: object, secret: string, aad = 'zoom'): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', keyFor(secret), iv, { authTagLength: 16 });
  const aadBuf = Buffer.from(aad);
  c.setAAD(aadBuf);
  const cipher = Buffer.concat([c.update(JSON.stringify(payload), 'utf8'), c.final()]);
  const tag = c.getAuthTag();
  const aadLen = Buffer.alloc(2); aadLen.writeUInt16LE(aadBuf.length);
  const cipherLen = Buffer.alloc(4); cipherLen.writeUInt32LE(cipher.length);
  return Buffer.concat([Buffer.from([iv.length]), iv, aadLen, aadBuf, cipherLen, cipher, tag]).toString('base64');
}

@Injectable()
export class ZoomService {
  private get clientId() { return process.env.ZOOM_CLIENT_ID || ''; }
  private get clientSecret() { return process.env.ZOOM_CLIENT_SECRET || ''; }
  get publicUrl() { return (process.env.PUBLIC_URL || '').replace(/\/+$/, ''); }

  isConfigured(): boolean {
    return !!(this.clientId && this.clientSecret && this.publicUrl);
  }

  getClientId(): string | null {
    return this.clientId || null;
  }

  get redirectUri() { return `${this.publicUrl}/zoom/oauth/callback`; }

  authorizeUrl(state: string): string {
    const q = new URLSearchParams({
      response_type: 'code',
      client_id: this.clientId,
      redirect_uri: this.redirectUri,
      state,
    });
    return `https://zoom.us/oauth/authorize?${q.toString()}`;
  }

  async exchangeCode(code: string): Promise<string> {
    const basic = Buffer.from(`${this.clientId}:${this.clientSecret}`).toString('base64');
    const res = await fetch('https://zoom.us/oauth/token', {
      method: 'POST',
      headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: this.redirectUri }).toString(),
    });
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok || !data.access_token) {
      throw new Error(`Zoom token exchange failed (${res.status}): ${data.reason || data.error || 'no access_token'}`);
    }
    return data.access_token;
  }

  async deeplink(accessToken: string): Promise<string> {
    const res = await fetch('https://api.zoom.us/v2/zoomapp/deeplink', {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'go' }),
    });
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok || !data.deeplink) {
      throw new Error(`Zoom deeplink failed (${res.status}): ${data.message || 'no deeplink'}`);
    }
    return data.deeplink;
  }

  decryptContext(header: string): ZoomContext {
    return decryptContextWithSecret(header, this.clientSecret);
  }

  /** Zoom "Secret Token" from the app's Feature > Access page; used to verify webhook calls. */
  get webhookSecret() { return process.env.ZOOM_WEBHOOK_SECRET || ''; }

  /** Verify x-zm-signature = "v0=" + HMAC-SHA256(`v0:${timestamp}:${rawBody}`, secret); timestamp must be within 5 min. */
  verifyWebhook(signature: string | undefined, timestamp: string | undefined, rawBody: string): boolean {
    if (!this.webhookSecret || !signature || !timestamp) return false;
    const ts = Number(timestamp);
    if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > 300) return false;
    const expected = `v0=${createHmac('sha256', this.webhookSecret).update(`v0:${timestamp}:${rawBody}`).digest('hex')}`;
    const a = Buffer.from(expected); const b = Buffer.from(signature);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  /** Answer to Zoom's endpoint.url_validation challenge. */
  validationResponse(plainToken: string) {
    return { plainToken, encryptedToken: createHmac('sha256', this.webhookSecret).update(plainToken).digest('hex') };
  }
}
