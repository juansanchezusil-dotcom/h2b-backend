// Unifica el país del perfil: los perfiles antiguos lo escribieron a mano ("Peru", "Perú ", "peru").
// La lista debe coincidir con lib/paises.ts del frontend.
const PAISES = [
  'Argentina',
  'Belice',
  'Bolivia',
  'Brasil',
  'Canadá',
  'Chile',
  'Colombia',
  'Costa Rica',
  'Cuba',
  'Ecuador',
  'El Salvador',
  'España',
  'Estados Unidos',
  'Guatemala',
  'Haití',
  'Honduras',
  'Jamaica',
  'México',
  'Nicaragua',
  'Panamá',
  'Paraguay',
  'Perú',
  'Puerto Rico',
  'República Dominicana',
  'Uruguay',
  'Venezuela',
  'Otro',
];

// Gentilicios que la gente escribió cuando el campo era de texto libre.
const ALIAS: Record<string, string> = {
  peruano: 'Perú', peruana: 'Perú', mexicano: 'México', mexicana: 'México', mejico: 'México', colombiano: 'Colombia', colombiana: 'Colombia',
};

const clave = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();

// Si no se reconoce, se muestra tal como lo escribió
export function normalizarPais(texto: string | null | undefined): string | null {
  const limpio = (texto || '').trim();
  if (!limpio) return null;
  const k = clave(limpio);
  return PAISES.find((p) => clave(p) === k) || ALIAS[k] || limpio;
}
