import { createHash } from 'crypto';
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { userHasActiveAccess } from '../auth/member';

// Cuántas llamadas a IA puede hacer una persona por día (UTC), sumando los 4 asistentes.
export const DAILY_AI_LIMIT = 20;
// Los turnos de entrevista del asistente de CV tienen tope aparte: una entrevista
// completa son varios mensajes y no debe gastar la cuota general.
export const CV_TURN_DAILY_LIMIT = 40;

// Quién pidió cada llamada, para atribuir el costo de IA a un miembro sin cambiar lo que devuelve el guard
const requestUsers = new WeakMap<Request, string>();
export const aiUserId = (request: Request): string | undefined => requestUsers.get(request);

interface GuardOptions {
  bucket?: string;
  limit?: number;
}

function adminClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
}

// Exige sesión de Supabase (header Authorization: Bearer <token>) y descuenta
// 1 del límite diario. Devuelve una respuesta de error si hay que cortar, o
// null si la llamada puede continuar.
export async function guardAiRequest(
  request: Request,
  headers: Record<string, string>,
  { bucket = 'ai', limit = DAILY_AI_LIMIT }: GuardOptions = {}
): Promise<NextResponse | null> {
  const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    return NextResponse.json(
      { errorCode: 'UNAUTHENTICATED', error: 'Inicia sesión para usar los asistentes de IA.' },
      { status: 401, headers }
    );
  }

  const supabase = adminClient();
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) {
    return NextResponse.json(
      { errorCode: 'UNAUTHENTICATED', error: 'Tu sesión expiró. Vuelve a iniciar sesión.' },
      { status: 401, headers }
    );
  }

  requestUsers.set(request, data.user.id);

  // Las llamadas a IA cuestan dinero: solo miembros con acceso vigente (antes bastaba cualquier cuenta con sesión)
  if (!(await userHasActiveAccess(supabase, data.user))) {
    return NextResponse.json(
      { errorCode: 'NO_ACCESS', error: 'Necesitas una membresía activa para usar los asistentes de IA.' },
      { status: 403, headers }
    );
  }

  const { data: used, error: rpcError } = await supabase.rpc('consume_ai_usage', {
    p_user: data.user.id,
    p_limit: limit,
    p_bucket: bucket,
  });
  // Sin contador no hay tope y cada llamada cuesta dinero: se corta hasta que vuelva a funcionar.
  if (rpcError || typeof used !== 'number') {
    console.error('consume_ai_usage falló, se bloquea la llamada:', rpcError?.message || `respuesta inesperada: ${used}`);
    return NextResponse.json(
      { errorCode: 'USAGE_UNAVAILABLE', error: 'Los asistentes de IA no están disponibles en este momento. Intenta de nuevo en unos minutos.' },
      { status: 503, headers }
    );
  }
  const overLimit = () =>
    NextResponse.json(
      { errorCode: 'DAILY_LIMIT', error: `Llegaste al límite de ${limit} usos de IA por hoy. Se reinicia mañana.` },
      { status: 429, headers }
    );
  if (used > limit) return overLimit();

  // El contador anterior se borra junto con la cuenta: este va por huella del correo, para que borrar la cuenta
  // y volver a entrar no devuelva el cupo del día.
  const email = (data.user.email || data.user.id).toLowerCase();
  const { data: allowed, error: emailError } = await supabase.rpc('consume_rate_limit', {
    p_bucket: `ai_${bucket}`,
    p_key: createHash('sha256').update(`ai:${email}`).digest('hex').slice(0, 32),
    p_window_seconds: 86400,
    p_limit: limit,
  });
  if (emailError) {
    console.error('consume_rate_limit falló, se bloquea la llamada:', emailError.message);
    return NextResponse.json(
      { errorCode: 'USAGE_UNAVAILABLE', error: 'Los asistentes de IA no están disponibles en este momento. Intenta de nuevo en unos minutos.' },
      { status: 503, headers }
    );
  }
  if (allowed === false) return overLimit();
  return null;
}
