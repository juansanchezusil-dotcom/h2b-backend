import { Resend } from 'resend';
import { renderBienvenida } from './templates';

const FROM = () => process.env.ENGAGEMENT_FROM || 'Juan Te Avisa <juan@mail.juanteavisa.com>';

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('es', { day: 'numeric', month: 'long', timeZone: 'America/Bogota' });

export type EstadoEntrega = 'enviado' | 'entregado' | 'rebotado' | 'spam' | 'fallido';

// Traduce el último evento de Resend. Abrir o hacer clic implica que el correo llegó.
export function estadoEntrega(evento: string | null | undefined): EstadoEntrega {
  if (evento === 'delivered' || evento === 'opened' || evento === 'clicked') return 'entregado';
  if (evento === 'bounced') return 'rebotado';
  if (evento === 'complained') return 'spam';
  if (evento === 'failed' || evento === 'canceled' || evento === 'suppressed') return 'fallido';
  return 'enviado';
}

// Pregunta a Resend qué pasó con un correo. Devuelve null si no se puede consultar (la llave debe tener acceso completo).
export async function consultarEntrega(id: string): Promise<EstadoEntrega | null> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return null;
  try {
    const { data, error } = await new Resend(apiKey).emails.get(id);
    if (error || !data) {
      console.error('No se pudo consultar la entrega en Resend:', error);
      return null;
    }
    return estadoEntrega(data.last_event);
  } catch (err) {
    console.error('Error consultando la entrega:', err);
    return null;
  }
}

// Envía el correo de bienvenida. Nunca lanza error: si falla, el acceso ya quedó activo y se informa en el resultado.
export async function sendBienvenida(opts: { email: string; dias: number | null; venceEl: string | null }): Promise<{ sent: boolean; reason?: string; id?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { sent: false, reason: 'Falta RESEND_API_KEY' };
  try {
    const rendered = renderBienvenida({
      email: opts.email,
      dias: opts.dias,
      venceFecha: opts.venceEl ? formatDate(opts.venceEl) : null,
      appUrl: process.env.APP_URL || 'https://app.juanteavisa.com',
    });
    const { data, error } = await new Resend(apiKey).emails.send({
      from: FROM(),
      to: opts.email,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      replyTo: process.env.ENGAGEMENT_REPLY_TO || undefined,
    });
    if (error) {
      console.error('Resend rechazó la bienvenida:', error);
      return { sent: false, reason: 'Resend rechazó el correo' };
    }
    return { sent: true, id: data?.id };
  } catch (err) {
    console.error('Error enviando la bienvenida:', err);
    return { sent: false, reason: 'Error al enviar' };
  }
}
