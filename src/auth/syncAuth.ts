import { timingSafeEqual } from 'crypto';

// Sistemas externos (el CRM del setter) reportan su costo de IA con "Authorization: Bearer <CRM_SYNC_SECRET>".
// Sin CRM_SYNC_SECRET definido nadie queda autorizado. Comparación de tiempo constante.
export function isSyncAuthorized(request: Request): boolean {
  const secret = process.env.CRM_SYNC_SECRET;
  if (!secret) return false;
  const sent = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const a = Buffer.from(sent);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

export interface ExternalCostInput {
  day: string;
  source: string;
  calls: number;
  costUsd: number;
}

// Valida el cuerpo que manda el CRM. Devuelve null si algo no cuadra.
export function parseExternalCost(body: unknown): ExternalCostInput | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  const day = typeof b.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.day) ? b.day : null;
  const source = typeof b.source === 'string' && /^[a-z0-9_-]{1,40}$/.test(b.source) ? b.source : null;
  const calls = Number(b.calls);
  const costUsd = Number(b.costUsd);
  if (!day || !source) return null;
  if (!Number.isInteger(calls) || calls < 0 || calls > 1_000_000) return null;
  if (!Number.isFinite(costUsd) || costUsd < 0 || costUsd > 100_000) return null;
  return { day, source, calls, costUsd };
}
