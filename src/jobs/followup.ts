// Calendario de seguimiento. Mantener sincronizado con el frontend: lib/seguimiento.ts.
import type { SupabaseClient } from '@supabase/supabase-js';

const DAY = 24 * 60 * 60 * 1000;

// Día en que cada postulación pasó de verdad a "postulado" (historial que llena un trigger). Sin historial
// (tarjetas antiguas) quien llama usa created_at.
export async function appliedDates(supabase: SupabaseClient, ids: string[]): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await supabase
      .from('application_events')
      .select('application_id, created_at')
      .in('application_id', ids.slice(i, i + 150))
      .in('to_status', ['postulado', 'seguimiento'])
      .eq('source', 'trigger')
      .order('created_at', { ascending: true });
    if (error) {
      console.error('No se pudo leer el historial de postulaciones (se usa created_at):', error);
      continue;
    }
    // Ordenado de más antiguo a más reciente: se queda con la primera vez que pasó a postulado
    for (const e of data || []) if (!found.has(e.application_id)) found.set(e.application_id, e.created_at);
  }
  return found;
}

export interface FollowupRow {
  created_at: string;
  reply_type?: string | null;
  followup1_sent_at?: string | null;
  followup2_sent_at?: string | null;
}

// true si hoy toca escribirle a la empresa (la fila ya está en "seguimiento")
export function isFollowupDue(row: FollowupRow, appliedAt: string | undefined, now: number): boolean {
  if (row.reply_type || row.followup2_sent_at) return false;
  const days = Math.floor((now - new Date(appliedAt || row.created_at).getTime()) / DAY);
  if (days >= 14) return true;
  return days >= 7 && !row.followup1_sent_at;
}
