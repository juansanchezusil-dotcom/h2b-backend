import { NextResponse } from 'next/server';
import { adminClient } from '../../../../../src/admin/auth';
import { isSyncAuthorized, parseExternalCost } from '../../../../../src/auth/syncAuth';

export const dynamic = 'force-dynamic';

// El CRM del setter manda aquí su total de IA del día (se reemplaza el valor de ese día y origen).
// Autorizado con CRM_SYNC_SECRET; no usa la sesión de admin.
export async function POST(request: Request) {
  if (!isSyncAuthorized(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const input = parseExternalCost(await request.json().catch(() => null));
  if (!input) return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 });

  const { error } = await adminClient()
    .from('ai_cost_external')
    .upsert(
      { day: input.day, source: input.source, calls: input.calls, cost_usd: input.costUsd, updated_at: new Date().toISOString() },
      { onConflict: 'day,source' }
    );
  if (error) {
    console.error('Error guardando ai_cost_external:', error.message);
    return NextResponse.json({ error: 'No se pudo guardar.' }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
