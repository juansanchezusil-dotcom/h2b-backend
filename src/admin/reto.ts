// Calendario del Reto de 30 días. El Reto empieza cuando la persona termina su perfil y el CV de su ruta
// principal (la base pone profiles.reto_inicio_el una sola vez). Antes de eso no hay día ni semana.
// Mismo cálculo en el frontend: lib/reto.ts. Si se cambia aquí, cambiarlo allá también.

const DAY = 24 * 60 * 60 * 1000;

export const RETO_DIAS = 30;

// profiles.reto_inicio_el (texto ISO) -> milisegundos; null si aún no empieza
export function retoInicioMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  return Number.isFinite(t) ? t : null;
}

// Días desde el inicio del Reto: 0 es el primer día; null si aún no empieza.
export function retoDia(now: number, inicioMs: number | null): number | null {
  return inicioMs === null ? null : Math.max(0, Math.floor((now - inicioMs) / DAY));
}

export type SemanaReto = 1 | 2 | 3;

export interface RetoSemana {
  semana: SemanaReto;
  titulo: string;
  // Una frase para el aviso push y los pasos para el correo
  push: string;
  pasos: string[];
}

export const RETO_SEMANAS: Record<SemanaReto, RetoSemana> = {
  1: {
    semana: 1,
    titulo: 'Semana 1: completa y busca',
    push: 'Empezó tu Reto de 30 días. Semana 1: haz tu CV de la Ruta B y guarda 10 ofertas verificadas.',
    pasos: [
      'Ya tienes tu perfil y tu CV de la Ruta A, así que hoy empieza tu Reto de 30 días.',
      'Esta semana toca completar y buscar. Haz el CV en inglés de tu Ruta B (tu puesto secundario) y tu carta de presentación. Cada ruta lleva su propio CV.',
      'Después entra a Ofertas, revisa que la empresa sea verificada y guarda 10 de tus dos rutas para poder elegir las mejores. Todavía no hace falta postular.',
    ],
  },
  2: {
    semana: 2,
    titulo: 'Semana 2: postula',
    push: 'Semana 2 del Reto: postula a tus primeras 10 empresas distintas desde la app.',
    pasos: [
      'Esta semana toca postular. Tu primer hito son 10 empresas distintas, ya verificadas.',
      'Postula desde la app para que cuente, y usa el redactor de correos con tu CV. Si una oferta te da dudas, pásala por el detector de estafas antes de postular.',
    ],
  },
  3: {
    semana: 3,
    titulo: 'Semana 3: seguimiento y ritmo',
    push: 'Semana 3 del Reto: da seguimiento a tus postulaciones y sigue sumando empresas.',
    pasos: [
      'Esta semana toca el seguimiento. A los 7, 14 y 21 días escríbele a las empresas que no respondieron.',
      'Y sigue postulando con el mismo ritmo. El Reto completo son 40 postulaciones a empresas distintas en 30 días. Un paso a la vez.',
    ],
  },
};

// Qué aviso semanal toca hoy: semana 1 los días 0 a 6 del Reto, semana 2 los días 7 a 13, semana 3 los días 14 a 20.
// El cron corre una vez al día; con la llave de cada semana el aviso sale una sola vez, en la primera corrida.
export function semanaDelAviso(now: number, inicioMs: number | null): RetoSemana | null {
  const d = retoDia(now, inicioMs);
  if (d === null) return null;
  if (d < 7) return RETO_SEMANAS[1];
  if (d < 14) return RETO_SEMANAS[2];
  if (d < 21) return RETO_SEMANAS[3];
  return null;
}
