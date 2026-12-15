import { NextResponse } from 'next/server';
import { adminClient, requireAdmin } from '../../../../src/admin/auth';
import { normalizarPais } from '../../../../src/admin/paises';
import { defaultAccessDays } from '../../../../src/admin/accessDays';
import { consultarEntrega, sendBienvenida } from '../../../../src/email/bienvenida';

const DAY_MS = 24 * 60 * 60 * 1000;
const PRECIOS_ANUALES = [259, 297];
const normalize = (email: unknown) => String(email || '').trim().toLowerCase();

// "cortesia" = acceso gratis, no cuenta como ingreso. Si la petición no lo indica, se conserva el origen que ya tenía.
const origenFinal = (cortesia: unknown, actual: string | null | undefined) =>
  cortesia === true ? 'cortesia' : cortesia === false ? 'manual' : actual || 'manual';

// Lista de membresías, las más recientes primero. Cada una trae su día de ingreso y su última visita
// (profiles.last_seen_at, o el último inicio de sesión) para saber si ya entró a la app.
export async function GET(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  const supabase = adminClient();
  const { data, error } = await supabase
    .from('accesos')
    .select('email, activo, vence_el, origen, created_at, bienvenida_id, bienvenida_estado, bienvenida_at, precio_anual')
    .order('created_at', { ascending: false, nullsFirst: false });
  if (error) {
    console.error('Error listando accesos:', error);
    return NextResponse.json({ error: 'No se pudo cargar la lista.' }, { status: 500 });
  }

  const users = new Map<string, { id: string; last_sign_in_at: string | null }>();
  for (let page = 1; page <= 10; page++) {
    const { data: list, error: usersError } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (usersError) {
      console.error('Error leyendo usuarios para la última visita:', usersError);
      break;
    }
    for (const u of list.users) {
      if (u.email) users.set(u.email.trim().toLowerCase(), { id: u.id, last_sign_in_at: u.last_sign_in_at ?? null });
    }
    if (list.users.length < 200) break;
  }
  const { data: profs } = await supabase.from('profiles').select('id, last_seen_at, pais_origen');
  const seen = new Map((profs || []).map((p) => [p.id, p.last_seen_at as string | null]));

  // Actualiza el estado de entrega de las bienvenidas recientes aún sin resultado. Pocas y en serie por el límite de Resend.
  const pendientes = (data || [])
    .filter((a) => a.bienvenida_id && a.bienvenida_estado === 'enviado' && Date.now() - new Date(a.bienvenida_at).getTime() < 7 * DAY_MS)
    .sort((a, b) => String(b.bienvenida_at).localeCompare(String(a.bienvenida_at)))
    .slice(0, 5);
  for (const a of pendientes) {
    const estado = await consultarEntrega(a.bienvenida_id);
    if (!estado) break;
    if (estado === a.bienvenida_estado) continue;
    a.bienvenida_estado = estado;
    const { error: saveError } = await supabase.from('accesos').update({ bienvenida_estado: estado }).eq('email', a.email);
    if (saveError) console.error('Error guardando el estado de la bienvenida:', saveError);
  }

  const paises = new Map((profs || []).map((p) => [p.id, normalizarPais(p.pais_origen)]));

  const accesos = (data || []).map(({ bienvenida_id: _id, ...a }) => {
    const u = users.get(String(a.email).trim().toLowerCase());
    const ultima_visita = (u && seen.get(u.id)) || u?.last_sign_in_at || null;
    return { ...a, ultima_visita, pais: (u && paises.get(u.id)) || null };
  });
  return NextResponse.json({ accesos });
}

// Da de alta o renueva (o deja indefinido con `indefinido: true`): suma `dias` desde hoy, o desde el vencimiento actual si todavía no venció
export async function POST(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  const body = await request.json().catch(() => ({}));
  const email = normalize(body.email);
  // Sin `dias` explícito, el servidor decide (30, o 35 si es persona nueva en la ventana de lanzamiento)
  const diasPedidos = body.dias === undefined || body.dias === null || body.dias === '' ? null : Number(body.dias);
  if (!email.includes('@')) return NextResponse.json({ error: 'Correo inválido' }, { status: 400 });

  // Acceso indefinido: sin fecha de vencimiento
  if (body.indefinido === true) {
    const { data: indef } = await adminClient().from('accesos').select('origen').eq('email', email).maybeSingle();
    const { error } = await adminClient()
      .from('accesos')
      .upsert({ email, activo: true, vence_el: null, origen: origenFinal(body.cortesia, indef?.origen) }, { onConflict: 'email' });
    if (error) {
      console.error('Error guardando acceso indefinido:', error);
      return NextResponse.json({ error: 'No se pudo guardar.' }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  if (diasPedidos !== null && (!Number.isFinite(diasPedidos) || diasPedidos < 1 || diasPedidos > 3650)) {
    return NextResponse.json({ error: 'Días inválidos (1 a 3650)' }, { status: 400 });
  }

  const supabase = adminClient();
  const { data: current } = await supabase.from('accesos').select('vence_el, activo, origen').eq('email', email).maybeSingle();
  const dias = diasPedidos ?? defaultAccessDays(!current);
  const currentEnd = current?.vence_el ? new Date(current.vence_el).getTime() : 0;
  const base = Math.max(Date.now(), currentEnd);
  // Bienvenida solo si no tenía un acceso vigente (alta nueva o reactivación); una renovación no la repite
  const yaVigente = !!current?.activo && (!current.vence_el || currentEnd > Date.now());
  const venceEl = new Date(base + dias * DAY_MS).toISOString();
  const origen = origenFinal(body.cortesia, current?.origen);

  const { error } = await supabase.from('accesos').upsert(
    { email, activo: true, vence_el: venceEl, origen },
    { onConflict: 'email' }
  );
  if (error) {
    console.error('Error guardando acceso:', error);
    return NextResponse.json({ error: 'No se pudo guardar.' }, { status: 500 });
  }
  const correo = yaVigente ? null : await sendBienvenida({ email, dias, venceEl });
  if (correo) {
    const { error: logError } = await supabase
      .from('accesos')
      .update({
        bienvenida_id: correo.id ?? null,
        bienvenida_estado: correo.sent ? 'enviado' : 'fallido',
        bienvenida_at: new Date().toISOString(),
      })
      .eq('email', email);
    if (logError) console.error('Error registrando la bienvenida:', logError);
  }
  return NextResponse.json({ ok: true, correoBienvenida: correo });
}

// Revoca de inmediato
export async function DELETE(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  const body = await request.json().catch(() => ({}));
  const email = normalize(body.email);
  if (!email) return NextResponse.json({ error: 'Falta el correo' }, { status: 400 });

  const { error } = await adminClient().from('accesos').update({ activo: false }).eq('email', email);
  if (error) {
    console.error('Error revocando acceso:', error);
    return NextResponse.json({ error: 'No se pudo revocar.' }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

// Marca o desmarca un acceso como cortesía (gratis) sin tocar sus fechas
export async function PATCH(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  const body = await request.json().catch(() => ({}));
  const email = normalize(body.email);
  // Precio anual pagado: 259, 297 o null (que el panel lo deduzca). No toca las fechas ni el origen.
  if (email && 'precioAnual' in body) {
    const precio = body.precioAnual === null ? null : Number(body.precioAnual);
    if (precio !== null && !PRECIOS_ANUALES.includes(precio)) return NextResponse.json({ error: 'Precio inválido' }, { status: 400 });
    const { error: precioError } = await adminClient().from('accesos').update({ precio_anual: precio }).eq('email', email);
    if (precioError) {
      console.error('Error guardando el precio anual:', precioError);
      return NextResponse.json({ error: 'No se pudo guardar.' }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }
  if (!email || typeof body.cortesia !== 'boolean') return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 });

  const { error } = await adminClient()
    .from('accesos')
    .update({ origen: body.cortesia ? 'cortesia' : 'manual' })
    .eq('email', email);
  if (error) {
    console.error('Error marcando cortesía:', error);
    return NextResponse.json({ error: 'No se pudo guardar.' }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
