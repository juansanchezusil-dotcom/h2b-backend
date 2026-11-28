// Asunto fijo del correo inicial de postulación, armado en código para que salga igual
// en el redactor y en "Postular": "Application for Front Desk Clerk H-2B Position – Angie Benites".
// Sin número de referencia de la oferta, sin empresa y sin ubicación.

const clean = (s: string) => s.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();

// Quita del puesto lo que el asunto ya agrega ("H-2B", "Position") para no repetirlo
function bareTitle(jobTitle: string): string {
  return clean(jobTitle)
    .replace(/\(?\s*H-?2B\s*\)?/gi, ' ')
    .replace(/\bposition\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-–,]+|[\s\-–,]+$/g, '');
}

export function initialSubjects(jobTitle: string, candidateName: string): { en: string; es: string } | null {
  const title = bareTitle(jobTitle);
  const name = clean(candidateName);
  // Sin puesto real o sin nombre real no hay asunto fijo: se deja el que escribió el modelo
  if (!title || /^the$/i.test(title) || !name || name.startsWith('[')) return null;
  return {
    en: `Application for ${title} H-2B Position – ${name}`,
    es: `Postulación al puesto H-2B de ${title} – ${name}`,
  };
}
