import { afterEach, describe, expect, it } from 'vitest';
import { isSyncAuthorized, parseExternalCost } from '../src/auth/syncAuth';

const req = (auth?: string) => new Request('http://x/', { headers: auth ? { authorization: auth } : {} });

describe('autorización del CRM', () => {
  afterEach(() => {
    delete process.env.CRM_SYNC_SECRET;
  });

  it('sin secreto configurado nadie pasa', () => {
    expect(isSyncAuthorized(req('Bearer undefined'))).toBe(false);
    expect(isSyncAuthorized(req('Bearer '))).toBe(false);
  });

  it('acepta solo el secreto exacto', () => {
    process.env.CRM_SYNC_SECRET = 'abc123';
    expect(isSyncAuthorized(req('Bearer abc123'))).toBe(true);
    expect(isSyncAuthorized(req('Bearer abc124'))).toBe(false);
    expect(isSyncAuthorized(req())).toBe(false);
  });
});

describe('cuerpo del costo externo', () => {
  it('acepta un total válido', () => {
    expect(parseExternalCost({ day: '2026-12-14', source: 'setter-crm', calls: 87, costUsd: 1.48 })).toEqual({
      day: '2026-12-14',
      source: 'setter-crm',
      calls: 87,
      costUsd: 1.48,
    });
  });

  it('rechaza fechas, orígenes y números inválidos', () => {
    expect(parseExternalCost(null)).toBeNull();
    expect(parseExternalCost({ day: '14/12/2026', source: 'a', calls: 1, costUsd: 1 })).toBeNull();
    expect(parseExternalCost({ day: '2026-12-14', source: 'A B', calls: 1, costUsd: 1 })).toBeNull();
    expect(parseExternalCost({ day: '2026-12-14', source: 'a', calls: -1, costUsd: 1 })).toBeNull();
    expect(parseExternalCost({ day: '2026-12-14', source: 'a', calls: 1.5, costUsd: 1 })).toBeNull();
    expect(parseExternalCost({ day: '2026-12-14', source: 'a', calls: 1, costUsd: -3 })).toBeNull();
  });
});
