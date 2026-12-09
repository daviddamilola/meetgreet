import { describe, expect, it } from 'vitest';
import { ZoomService, encryptContext } from './zoom.service';

describe('zoom context', () => {
  const payload = { typ: 'zoomapp', uid: 'abc', mid: 'm1', ts: 1 };
  process.env.ZOOM_CLIENT_SECRET = 's3cret';
  const svc = new ZoomService();

  it('round-trips', () => {
    expect(svc.decryptContext(encryptContext(payload, 's3cret'))).toEqual(payload);
  });

  it('rejects tampered tag', () => {
    const buf = Buffer.from(encryptContext(payload, 's3cret'), 'base64');
    buf[buf.length - 1] ^= 0xff;
    expect(() => svc.decryptContext(buf.toString('base64'))).toThrow();
  });
});
