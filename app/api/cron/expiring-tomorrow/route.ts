export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { Resend } from 'resend';
import { adminClient } from '../../../../src/admin/auth';
import { loadRadarInput } from '../../../../src/admin/loadRadar';
import { computeRadar } from '../../../../src/admin/radar';
import { isCronAuthorized } from '../../../../src/auth/cronAuth';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Aviso para Juan: quién vence mañana (diasParaVencer = 1, el mismo cálculo del radar). Corre a las 10 am de Lima.
// Solo escribe si hay alguien; no toca a los miembros ni usa el interruptor ENGAGEMENT_EMAILS.
export async function GET(request: Request) {
  if (!isCronAuthorized(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const now = Date.now();
    const supabase = adminClient();
    const { miembros } = computeRadar(await loadRadarInput(supabase, now));
    const vencen = miembros.filter((m) => m.diasParaVencer === 1);
    if (!vencen.length) return NextResponse.json({ ok: true, vencen: 0 });

    if (!process.env.RESEND_API_KEY) return NextResponse.json({ error: 'Falta RESEND_API_KEY' }, { status: 500 });
    const resend = new Resend(process.env.RESEND_API_KEY);
    const to = process.env.EXPIRY_ALERT_TO || 'juan.sanchez.usil@gmail.com';
    const fecha = (iso: string | null) =>
      iso ? new Date(iso).toLocaleDateString('es-PE', { day: 'numeric', month: 'long', timeZone: 'America/Lima' }) : '';

    const rows = vencen.map((m) => ({
      nombre: m.nombre || '(sin nombre)',
      email: m.email,
      vence: fecha(m.venceEl),
      postulaciones: m.postulaciones30,
    }));
    const subject = `Mañana vence el acceso de ${rows.length} ${rows.length === 1 ? 'miembro' : 'miembros'}`;
    const html = `<p>Estos miembros vencen mañana:</p><ul>${rows
      .map(
        (r) =>
          `<li><strong>${esc(r.nombre)}</strong> (${esc(r.email)}) — vence el ${esc(r.vence)}, ${r.postulaciones} postulaciones en 30 días</li>`
      )
      .join('')}</ul>`;
    const text = `Estos miembros vencen mañana:\n${rows
      .map((r) => `- ${r.nombre} (${r.email}) — vence el ${r.vence}, ${r.postulaciones} postulaciones en 30 días`)
      .join('\n')}`;

    const { error } = await resend.emails.send({
      from: process.env.ENGAGEMENT_FROM || 'Juan Te Avisa <juan@mail.juanteavisa.com>',
      to,
      subject,
      html,
      text,
    });
    if (error) {
      console.error('Resend rechazó el aviso de vencimientos:', error);
      return NextResponse.json({ error: 'No se pudo enviar el aviso.' }, { status: 500 });
    }
    return NextResponse.json({ ok: true, vencen: rows.length });
  } catch (err) {
    console.error('Error en el aviso de vencimientos de mañana:', err);
    return NextResponse.json({ error: 'Falló el aviso.' }, { status: 500 });
  }
}
