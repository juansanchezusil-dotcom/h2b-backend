export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { Resend } from 'resend';
import { runEngagement } from '../../../../src/email/engagement';
import { runMapaSequence } from '../../../../src/email/mapaSequence';
import { runJobAlerts } from '../../../../src/email/jobAlerts';
import { runPush } from '../../../../src/push/runPush';
import { runErrorDigest } from '../../../../src/errors/errorDigest';
import { appliedDates } from '../../../../src/jobs/followup';
import { isCronAuthorized } from '../../../../src/auth/cronAuth';

export async function GET(request: Request) {
  if (!isCronAuthorized(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Usamos la SERVICE_ROLE_KEY (no la anon) porque necesitamos leer el correo
  // real del usuario desde auth.users, algo que la clave pública no permite.
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const resend = new Resend(process.env.RESEND_API_KEY!);

  // El conteo parte del día en que la postulación pasó de verdad a "postulado" (historial de cambios de
  // estado, que llena un trigger), no del día en que se creó la tarjeta: quien guarda una oferta y postula
  // días después no debe heredar esos días. Sin historial (tarjetas antiguas) se usa created_at. Nunca
  // last_updated: cambia con cualquier edición (una nota, un drag) y reiniciaría el conteo sin querer.
  const appliedAt = new Map<string, string>();
  const fillApplied = async (apps: { id: string }[]) => {
    const ids = apps.map((a) => a.id).filter((id) => !appliedAt.has(id));
    for (const [id, date] of await appliedDates(supabase, ids)) appliedAt.set(id, date);
  };
  const daysSinceApplied = (app: { id: string; created_at: string }) =>
    (Date.now() - new Date(appliedAt.get(app.id) || app.created_at).getTime()) / (1000 * 60 * 60 * 24);

  const getUserEmail = async (userId: string) => {
    const { data, error } = await supabase.auth.admin.getUserById(userId);
    if (error || !data?.user?.email) return null;
    return data.user.email;
  };

  let movedDay5 = 0;
  let promoted7 = 0;
  let reminders14 = 0;
  let closed21 = 0;
  const failures: string[] = [];

  // ======================================================
  // PASO 1 — DÍA 21: correo final + mover a "rechazado"
  // Se procesa primero para que una postulación muy vieja
  // (ej. olvidada por semanas) no reciba también el correo
  // de día 14 en la misma corrida.
  // ======================================================
  const { data: day21Candidates, error: day21Error } = await supabase
    .from('applications')
    .select('*')
    .eq('status', 'seguimiento')
    .eq('reminder_21_sent', false);

  if (day21Error) {
    console.error('Error consultando candidatos día 21:', day21Error);
  }

  await fillApplied(day21Candidates || []);
  for (const app of (day21Candidates || []).filter((a: { reply_type?: string | null }) => !a.reply_type)) { // si el empleador ya respondió, no se le recuerda hacer seguimiento
    if (daysSinceApplied(app) < 21) continue;

    const email = await getUserEmail(app.user_id);
    if (!email) {
      failures.push(`día21:${app.id} sin correo`);
      continue;
    }

    const { error: sendError } = await resend.emails.send({
      from: 'Juan Te Avisa <recordatorios@mail.juanteavisa.com>',
      to: email,
      subject: `❌ Sin respuesta de ${app.company_name} — movida a No Respondido`,
      html: `
        <p>Hola,</p>
        <p>Han pasado 21 días desde tu postulación a <strong>${app.company_name}</strong>
        (${app.job_title || 'vacante H-2B'}) sin ninguna actualización.</p>
        <p>Siguiendo el sistema, movimos esta tarjeta a <strong>"No Respondido"</strong> en tu CRM.
        Esto no significa que hayas hecho algo mal — así funciona el proceso, y lo importante
        es seguir aplicando a nuevas empresas en paralelo.</p>
        <p>Entra a tu <a href="https://app.juanteavisa.com">Portal H-2B</a> para ver el detalle
        o volver a marcarla como activa si de pronto sí te responden.</p>
      `,
    });

    if (sendError) {
      console.error(`Resend rechazó el correo día 21 para ${app.id}:`, sendError);
      failures.push(`día21:${app.id} resend-error`);
      continue;
    }

    const { error: updateError } = await supabase
      .from('applications')
      .update({ status: 'no_respondido', reminder_21_sent: true })
      .eq('id', app.id);

    if (updateError) {
      console.error(`Correo día 21 enviado pero no se pudo actualizar ${app.id}:`, updateError);
      failures.push(`día21:${app.id} update-error`);
      continue;
    }

    closed21++;
  }

  // ======================================================
  // PASO 2 — DÍA 14: recordatorio (sin cambio de estado)
  // ======================================================
  const { data: day14Candidates, error: day14Error } = await supabase
    .from('applications')
    .select('*')
    .eq('status', 'seguimiento')
    .eq('reminder_14_sent', false);

  if (day14Error) {
    console.error('Error consultando candidatos día 14:', day14Error);
  }

  await fillApplied(day14Candidates || []);
  for (const app of (day14Candidates || []).filter((a: { reply_type?: string | null }) => !a.reply_type)) { // si el empleador ya respondió, no se le recuerda hacer seguimiento
    const days = daysSinceApplied(app);
    if (days < 14) continue;

    const email = await getUserEmail(app.user_id);
    if (!email) {
      failures.push(`día14:${app.id} sin correo`);
      continue;
    }

    const { error: sendError } = await resend.emails.send({
      from: 'Juan Te Avisa <recordatorios@mail.juanteavisa.com>',
      to: email,
      subject: `⚠️ Último aviso: sigue sin respuesta de ${app.company_name}`,
      html: `
        <p>Hola,</p>
        <p>Tu postulación a <strong>${app.company_name}</strong> (${app.job_title || 'vacante H-2B'})
        lleva ${Math.floor(days)} días en seguimiento sin actualización.</p>
        <p>Este es tu último aviso — si no hay respuesta antes del día 21, la moveremos
        automáticamente a "No Respondido".</p>
        <p>Te recomendamos escribirle a la empresa una última vez para preguntar por el estado.</p>
        <p>Entra a tu <a href="https://app.juanteavisa.com">Portal H-2B</a> para ver el detalle.</p>
      `,
    });

    if (sendError) {
      console.error(`Resend rechazó el correo día 14 para ${app.id}:`, sendError);
      failures.push(`día14:${app.id} resend-error`);
      continue;
    }

    const { error: updateError } = await supabase
      .from('applications')
      .update({ reminder_14_sent: true })
      .eq('id', app.id);

    if (updateError) {
      console.error(`Correo día 14 enviado pero no se pudo marcar ${app.id}:`, updateError);
      failures.push(`día14:${app.id} update-error`);
      continue;
    }

    reminders14++;
  }

  // ======================================================
  // PASO 3 — DÍA 7: envía el primer aviso de seguimiento (y pasa a
  // "seguimiento" la que todavía siga en "postulado")
  //
  // Incluye también 'seguimiento': si la persona mueve la tarjeta a mano
  // con el botón del CRM antes de que corra el cron, la fila deja de estar
  // en 'postulado' y el filtro original nunca la volvía a encontrar — el
  // correo de día 7 se saltaba para siempre aunque reminder_7_sent
  // siguiera en false. Acotado a <14 días para no chocar con el correo de
  // día 14 (PASO 2, ya corrido) si el catch-up llega tarde.
  // ======================================================
  const { data: day7Candidates, error: day7Error } = await supabase
    .from('applications')
    .select('*')
    .in('status', ['postulado', 'seguimiento'])
    .eq('reminder_7_sent', false);

  if (day7Error) {
    console.error('Error consultando candidatos día 7:', day7Error);
  }

  await fillApplied(day7Candidates || []);
  for (const app of (day7Candidates || []).filter((a: { reply_type?: string | null }) => !a.reply_type)) { // si el empleador ya respondió, no se le recuerda hacer seguimiento
    const days = daysSinceApplied(app);
    if (days < 7 || days >= 14) continue;

    const email = await getUserEmail(app.user_id);
    if (!email) {
      failures.push(`día7:${app.id} sin correo`);
      continue;
    }

    const { error: sendError } = await resend.emails.send({
      from: 'Juan Te Avisa <recordatorios@mail.juanteavisa.com>',
      to: email,
      subject: `📅 Toca dar seguimiento a ${app.company_name}`,
      html: `
        <p>Hola,</p>
        <p>Ya pasaron 7 días desde que postulaste a <strong>${app.company_name}</strong>
        (${app.job_title || 'vacante H-2B'}) y aún no has recibido respuesta.</p>
        <p>La tarjeta está en <strong>"Seguimiento"</strong> en tu CRM. Te recomendamos
        escribirle a la empresa para preguntar por el estado de tu postulación.</p>
        <p>Entra a tu <a href="https://app.juanteavisa.com">Portal H-2B</a> para ver el detalle
        y usar la plantilla de seguimiento del Kit de Inicio Rápido.</p>
      `,
    });

    if (sendError) {
      console.error(`Resend rechazó el correo día 7 para ${app.id}:`, sendError);
      failures.push(`día7:${app.id} resend-error`);
      continue;
    }

    const { error: updateError } = await supabase
      .from('applications')
      .update({ status: 'seguimiento', reminder_7_sent: true })
      .eq('id', app.id);

    if (updateError) {
      console.error(`Correo día 7 enviado pero no se pudo promover ${app.id}:`, updateError);
      failures.push(`día7:${app.id} update-error`);
      continue;
    }

    promoted7++;
  }

  // ======================================================
  // PASO 4 — DÍA 5: "postulado" → "seguimiento", sin correo. La tarjeta
  // avisa en la app cuántos días faltan para escribir. Solo días 5 y 6:
  // las más antiguas las trata el paso 3.
  // ======================================================
  const { data: day5Candidates, error: day5Error } = await supabase
    .from('applications')
    .select('id, created_at, reply_type')
    .eq('status', 'postulado');

  if (day5Error) {
    console.error('Error consultando candidatos día 5:', day5Error);
  }

  await fillApplied(day5Candidates || []);
  for (const app of (day5Candidates || []).filter((a: { reply_type?: string | null }) => !a.reply_type)) {
    const days = daysSinceApplied(app);
    if (days < 5 || days >= 7) continue;

    const { error: updateError } = await supabase
      .from('applications')
      .update({ status: 'seguimiento' })
      .eq('id', app.id)
      .eq('status', 'postulado'); // si la persona la movió mientras tanto, no se toca

    if (updateError) {
      console.error(`No se pudo pasar a seguimiento ${app.id}:`, updateError);
      failures.push(`día5:${app.id} update-error`);
      continue;
    }

    movedDay5++;
  }

  // Correos de renovación y reenganche. Vienen apagados (ENGAGEMENT_EMAILS) y un fallo aquí nunca debe
  // afectar a los recordatorios de arriba, que ya se procesaron.
  let engagement: unknown = null;
  try {
    engagement = await runEngagement({ supabase, resend, now: Date.now(), includeDigest: true });
  } catch (err) {
    console.error('Error en los correos de renovación y reenganche:', err);
    engagement = { error: 'falló, ver los registros' };
  }

  // Secuencia de correos de la masterclass para los contactos del Mapa público (apagada por defecto)
  let mapaSequence: unknown = null;
  try {
    mapaSequence = await runMapaSequence({ supabase, resend, now: Date.now() });
  } catch (err) {
    console.error('Error en la secuencia del Mapa público:', err);
    mapaSequence = { error: 'falló, ver los registros' };
  }

  // Aviso semanal de ofertas nuevas del puesto de cada miembro (mismo interruptor que los demás correos)
  let jobAlerts: unknown = null;
  try {
    jobAlerts = await runJobAlerts({ supabase, resend, now: Date.now() });
  } catch (err) {
    console.error('Error en los avisos de ofertas:', err);
    jobAlerts = { error: 'falló, ver los registros' };
  }

  // Avisos push en el celular (solo quien los activó): ofertas nuevas de su puesto y seguimientos pendientes
  let push: unknown = null;
  try {
    push = await runPush({ supabase, now: Date.now() });
  } catch (err) {
    console.error('Error en los avisos push:', err);
    push = { error: 'falló, ver los registros' };
  }

  // Resumen de errores de la app para el administrador (solo si hubo)
  let errorDigest: unknown = null;
  try {
    errorDigest = await runErrorDigest({ supabase, resend, now: Date.now() });
  } catch (err) {
    console.error('Error en el resumen de errores de la app:', err);
    errorDigest = { error: 'falló, ver los registros' };
  }

  return NextResponse.json({
    message: 'Recordatorios procesados',
    jobAlerts,
    push,
    errorDigest,
    mapaSequence,
    movedDay5,
    promoted7,
    reminders14,
    closed21,
    failures,
    engagement,
  });
}