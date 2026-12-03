// Lecciones del Classroom de Skool que el asistente puede recomendar. La IA solo elige códigos de esta lista;
// los links los pone el código, así nunca inventa una URL. Sacadas del Classroom el 2026-12-03: si se
// crea, borra o renombra una lección en Skool, hay que actualizar esta lista.

export const MAX_LECCIONES = 2;

const CLASSROOM = 'https://www.skool.com/busca-tu-patrocinador-h2b-2085/classroom';

// [código, curso, id de la lección, título, temas extra para que la IA acierte]
const LISTA: [string, string, string, string, string?][] = [
  ['0.1', 'd6ebf92d', '6e09a95e057b4c0d8161c8267eeca608', 'Bienvenida: quién soy, qué es PRO y qué no es'],
  ['0.2', 'd6ebf92d', '0c7af8837b474009bc85f149c8c19c1e', 'Cómo funciona todo: Skool, foro y lives'],
  ['0.2.1', 'd6ebf92d', 'ec00c3ab504e42ba84965bdc9d51ed9a', 'Cómo funciona la APP'],
  ['0.3', 'd6ebf92d', '2e0adfb1a4b744899e1d1be74180683f', 'Tu primera semana: tu Mapa H2B Personal', 'pestaña Mi Mapa, por dónde empezar'],
  ['0.4', 'd6ebf92d', '26d2b2c8ad3843ffaa79912d99157244', 'Tu CV y cover letter con los asistentes IA'],
  ['0.5', 'd6ebf92d', 'd3606fbd288d40b1997a8fc8f50e028c', 'El Reto H2B en Acción: tus 30 días', 'reto, insignia'],
  ['0.6', 'd6ebf92d', '1d5ec43a76444bb89ea476efd014567d', 'Preséntate y conoce el Código Juan Te Avisa', 'reglas de la comunidad'],
  ['1.1', '2290fea8', 'a1575c752e9144a5b3ea798ade60b78f', '¿Qué es la visa H-2B?'],
  ['1.2', '2290fea8', '8aa9093bd7b34477beb87507bb8a0162', 'Beneficios y límites (temporal, no agrícola)', 'duración, cupo anual'],
  ['1.3', '2290fea8', '009960f14a544e5b98712ef3167f76b2', 'Requisitos y países elegibles'],
  ['1.4', '2290fea8', '43256f98dedf4884a0bb784f9d6a64d2', 'Mitos vs. realidad'],
  ['1.5', '2290fea8', 'a3a85e833c4748d9b9f7fa53bc8c73f6', 'El proceso completo en 6 pasos', 'certificación laboral DOL, petición USCIS'],
  ['1.6', '2290fea8', 'f291e79f2457420a82e97c6747ed1f10', '¿Cuánto tarda? Temporada y cuándo postular', 'fechas, verano, invierno'],
  ['1.7', '2290fea8', '96ce7d9c3809406ebab0fdec450e19de', 'Costos reales: qué paga el empleador y qué tú', 'cobros, cuánto cuesta'],
  ['2.1', '5059628f', '404cbbc6daba47c28f0b9e9f3055e3eb', 'Las industrias que más contratan', 'sectores'],
  ['2.2', '5059628f', 'bc0912f14aa54799a34e9ce83dc196cc', 'Dónde hay más demanda (Hub de USCIS)', 'estados'],
  ['2.3', '5059628f', '7feb487f44f644abaf8a4d58e4afc5a5', 'Elige tu puesto según tu experiencia'],
  ['3.1', 'e9d0ab9f', '333c9295e0234cd8b2947b9176919e23', 'SeasonalJobs (DOL) paso a paso', 'buscar ofertas'],
  ['3.2', 'e9d0ab9f', '9a6c61378e6e4f5196d0cd9e82a00090', 'H-2B Employer Data Hub (USCIS)', 'empresas que han patrocinado'],
  ['3.3', 'e9d0ab9f', '846a005cdf864cbaa3b98f177066d9d1', 'Bolsas de empleo estatales'],
  ['3.4', 'e9d0ab9f', 'cbfab05b81f74c779c736f8e7418fb9c', 'Agencias y Portales web de Trabajo', 'reclutadores'],
  ['3.5', 'e9d0ab9f', 'f2bc533680ba4a88b502c0815efe2bf0', 'Postulación pasiva VS postulación activa'],
  ['3.6', 'e9d0ab9f', '4e837e19bbd74c25a83520537f5d40d5', 'Señales y detector de estafas', 'fraude, oferta real o falsa'],
  ['3.7', 'e9d0ab9f', 'bb21ad30cdff4819987a0235f7b6c5b9', 'Usa la app: ofertas, empresas y agencias'],
  ['4.1', '7a3400ad', 'ea81e4fcde47439980c2935b89f3feeb', 'CV latino vs. CV americano', 'resume'],
  ['4.2', '7a3400ad', 'cc5e96dbb5f7480cba4cf560a638a47b', 'La estructura de tu CV'],
  ['4.3', '7a3400ad', '02d85f33548f40ed8c461774647aa9cd', 'Palabras clave y verbos de acción', 'CV'],
  ['4.4', '7a3400ad', 'e695e77ac3d34bbb9ab9fa89785a89fd', 'Cover letter: los 3 párrafos', 'carta de presentación'],
  ['4.5', '7a3400ad', '88b5e2ee4ee541bc9712f1436e13f547', 'Adapta tu CV con el Asistente de IA'],
  ['4.6', '7a3400ad', '81a443fb2c1e4ddc9c4dd472c1530ffa', 'Checklist de documentos', 'documentos para postular'],
  ['5.1', '7f45701a', '773a5433a35c40b2849eee38201afeb5', 'Cómo postular: correo, formulario o llamada'],
  ['5.2', '7f45701a', '9117e1427f7f49dc96502c47de515f68', 'Escribe tu correo con el Redactor de la app'],
  ['5.3', '7f45701a', '6f41e51c8185481bb1ebbbbf5faa7bcf', 'La regla 7-14-21: seguimiento que funciona', 'no me responden'],
  ['5.4', '7f45701a', 'dda55fe600ad47e09fb3f79a52238021', 'Tu CRM en la app: organiza tus postulaciones'],
  ['5.6', '7f45701a', '9b74403a343242bea321ff901a68c267', 'Tu plan de 90 días'],
  ['6.1', 'f27ba758', 'a8f7fc276f2149628c4d98adb803a942', 'Cómo es una entrevista H-2B', 'entrevista con el empleador'],
  ['6.2', 'f27ba758', 'cd1070d3e7a2413aa1bb142b9dccfaae', 'Preguntas frecuentes en inglés y respuestas', 'entrevista con el empleador'],
  ['6.3', 'f27ba758', '603a0e755547434490cf2804f03c19ee', 'Practica con el Simulador de entrevista'],
  ['6.4', 'f27ba758', '8137c864f0384744982681ae056387de', 'Te ofrecieron trabajo: qué revisar antes', 'contrato'],
  ['7.1', 'fde771c3', '769969b7cd5a408fb7edb85bbbfb85ea', 'Qué hace tu empleador después de contratarte'],
  ['7.2', 'fde771c3', '75faaa2fdad14a37abecb61edeea3c16', 'Tu cita consular: formulario y entrevista', 'DS-160, consulado, embajada'],
  ['7.3', 'fde771c3', '98ce9d89139541ea98713bc8dcad2c32', 'Documentos para llevar (checklist)', 'cita consular, viaje'],
  ['7.4', 'fde771c3', 'f7e7be800fb24d7c8684ee0e5c67546a', 'Tus primeras semanas en EE. UU.'],
  ['9.3', '5fb63fe2', '993144f874734b8ab348a2ccbead9028', '¿Te trabaste? Cómo pedir ayuda'],
];

export const CATALOGO_LECCIONES = LISTA.map(([codigo, , , titulo, temas]) => `${codigo} ${titulo}${temas ? ` (${temas})` : ''}`).join('\n');

export interface Leccion {
  titulo: string;
  url: string;
}

const POR_CODIGO = new Map<string, Leccion>(
  LISTA.map(([codigo, curso, id, titulo]) => [codigo, { titulo: `${codigo} ${titulo}`, url: `${CLASSROOM}/${curso}?md=${id}` }])
);

// Convierte los códigos que devolvió la IA en lecciones reales; ignora lo que no exista.
export function resolverLecciones(raw: unknown): Leccion[] {
  if (!Array.isArray(raw)) return [];
  const codigos = new Set(raw.filter((c): c is string => typeof c === 'string').map((c) => c.trim()));
  return [...codigos].flatMap((c) => POR_CODIGO.get(c) ?? []).slice(0, MAX_LECCIONES);
}
