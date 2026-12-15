import type { Autonomy, CandidateProfile, Experience, Gap } from './types';
import { asArray, asRaw } from '../../utils/raw';

// Tope recomendado de experiencias: con más, el CV pasa de 2 hojas. Si llega una más, la persona elige cuál sacar.
export const MAX_EXPERIENCES = 8;

const AUTONOMY_LEVELS: Autonomy[] = ['observo', 'ayudaba', 'supervisado', 'solo', 'ensena'];

// Borradores guardados con la escala anterior: se convierten al nivel más cercano sin subirlo
const LEGACY_AUTONOMY: Record<string, Autonomy> = { conoce: 'observo', realizaba: 'supervisado', avanzado: 'ensena' };

const clip = (v: unknown, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function list(v: unknown, maxItems = 15, maxLen = 200): string[] {
  if (!Array.isArray(v)) return [];
  return v.map((x) => clip(x, maxLen)).filter(Boolean).slice(0, maxItems);
}

function union(a: string[], b: string[], maxItems = 15): string[] {
  const seen = new Set(a.map((s) => s.toLowerCase()));
  const out = [...a];
  for (const s of b) {
    if (!seen.has(s.toLowerCase())) {
      seen.add(s.toLowerCase());
      out.push(s);
    }
  }
  return out.slice(0, maxItems);
}

export function emptyProfile(): CandidateProfile {
  return {
    fullName: '', city: '', phone: '', email: '', teams: '', targetRole: '', industry: '', englishLevel: '',
    route: '', experiences: [], education: [], certifications: [], languages: [], skills: [], notDone: [],
    availability: '', passport: '', closed: [], preferences: [],
  };
}

function cleanExperience(input: unknown, fallbackId: string): Experience {
  const raw = asRaw(input);
  const id = /^e\d{1,2}$/.test(clip(raw.id, 6)) ? clip(raw.id, 6) : fallbackId;
  const kind = raw.kind === 'formal' || raw.kind === 'informal' ? raw.kind : '';
  const level = clip(raw.autonomy, 20);
  const autonomy: Autonomy = AUTONOMY_LEVELS.find((a) => a === level) || (Object.hasOwn(LEGACY_AUTONOMY, level) ? LEGACY_AUTONOMY[level] : '');
  return {
    id, kind, autonomy, supervision: clip(raw.supervision, 100),
    title: clip(raw.title, 100), company: clip(raw.company, 100), location: clip(raw.location, 100),
    dates: clip(raw.dates, 80), duration: clip(raw.duration, 80),
    tasks: list(raw.tasks), tools: list(raw.tools), results: list(raw.results),
  };
}

// Limpia y acota cualquier perfil que venga de fuera (cliente o modelo): tipos correctos,
// textos recortados, listas con tope. Nada que no sea un campo conocido pasa.
export function sanitizeProfile(input: unknown): CandidateProfile {
  const p = emptyProfile();
  if (!input || typeof input !== 'object') return p;
  const raw = asRaw(input);
  p.fullName = clip(raw.fullName, 100);
  p.city = clip(raw.city, 100);
  p.phone = clip(raw.phone, 40);
  p.email = clip(raw.email, 120);
  p.teams = clip(raw.teams, 120);
  p.targetRole = clip(raw.targetRole, 100);
  p.industry = clip(raw.industry, 100);
  p.englishLevel = clip(raw.englishLevel, 60);
  p.route = raw.route === 'A' || raw.route === 'B' || raw.route === 'C' ? raw.route : '';
  p.education = list(raw.education);
  p.certifications = list(raw.certifications);
  p.languages = list(raw.languages);
  p.skills = list(raw.skills, 20);
  p.notDone = list(raw.notDone);
  p.availability = clip(raw.availability, 250);
  p.passport = raw.passport === 'yes' || raw.passport === 'no' ? raw.passport : '';
  p.closed = list(raw.closed, 20, 30);
  p.preferences = list(raw.preferences, 10, 250);
  p.experiences = asArray(raw.experiences).slice(0, MAX_EXPERIENCES).map((e, i) => cleanExperience(e, `e${i + 1}`));
  return p;
}

// Aplica lo que el modelo extrajo del último mensaje sobre el perfil acumulado.
// Los textos nuevos reemplazan solo si no vienen vacíos; las listas se suman sin repetir.
export function mergeProfile(base: CandidateProfile, rawUpdates: unknown): CandidateProfile {
  return mergeProfileDetailed(base, rawUpdates).profile;
}

// Igual que mergeProfile, pero también dice qué experiencias nuevas no entraron por el tope,
// para que el asistente se lo diga a la persona en vez de decir "agregado".
// rawUpdates.remove_experience_ids saca primero las experiencias que la persona eligió quitar.
export function mergeProfileDetailed(base: CandidateProfile, rawUpdates: unknown): { profile: CandidateProfile; overflow: string[] } {
  const overflow: string[] = [];
  const removeIds = new Set(asArray(asRaw(rawUpdates).remove_experience_ids).filter((x): x is string => typeof x === 'string'));
  const up = sanitizeProfile(rawUpdates);
  const out: CandidateProfile = JSON.parse(JSON.stringify(base));
  if (removeIds.size) out.experiences = out.experiences.filter((e) => !removeIds.has(e.id));
  const scalars = ['fullName', 'city', 'phone', 'email', 'teams', 'targetRole', 'industry', 'englishLevel'] as const;
  for (const k of scalars) if (up[k]) out[k] = up[k];
  if (up.route) out.route = up.route;
  // replace_lists: la persona pidió corregir o quitar algo de esa lista, y profile_updates trae la lista completa nueva
  const replace = new Set(asArray(asRaw(rawUpdates).replace_lists).filter((x): x is string => typeof x === 'string'));
  const raw = asRaw(rawUpdates);
  const replaceable = ['education', 'certifications', 'skills', 'preferences'] as const;
  for (const k of replaceable) if (replace.has(k) && Array.isArray(raw[k])) out[k] = [];
  out.preferences = union(out.preferences, up.preferences, 10);
  out.education = union(out.education, up.education);
  out.certifications = union(out.certifications, up.certifications);
  out.languages = union(out.languages, up.languages);
  out.skills = union(out.skills, up.skills, 20);
  out.notDone = union(out.notDone, up.notDone);
  if (up.availability) out.availability = up.availability;
  if (up.passport) out.passport = up.passport;
  out.closed = union(out.closed, up.closed, 20);

  const rawExps = asArray(asRaw(rawUpdates).experiences).slice(0, MAX_EXPERIENCES + 4);
  rawExps.forEach((rawExp) => {
    const wantedId = clip(asRaw(rawExp).id, 6);
    const existing = out.experiences.find((e) => e.id === wantedId);
    const nextId = () => {
      let n = out.experiences.length + 1;
      while (out.experiences.some((e) => e.id === `e${n}`)) n++;
      return `e${n}`;
    };
    const incoming = cleanExperience(rawExp, existing ? existing.id : nextId());
    if (existing) {
      const fill = <K extends 'kind' | 'autonomy' | 'supervision' | 'title' | 'company' | 'location' | 'dates' | 'duration'>(k: K) => {
        if (incoming[k]) existing[k] = incoming[k];
      };
      (['kind', 'autonomy', 'supervision', 'title', 'company', 'location', 'dates', 'duration'] as const).forEach(fill);
      existing.tasks = union(existing.tasks, incoming.tasks);
      existing.tools = union(existing.tools, incoming.tools);
      existing.results = union(existing.results, incoming.results);
    } else if (incoming.title || incoming.tasks.length) {
      if (out.experiences.length < MAX_EXPERIENCES) out.experiences.push(incoming);
      else overflow.push([incoming.title, incoming.company].filter(Boolean).join(' en '));
    }
  });
  return { profile: out, overflow };
}

// Lo que falta, decidido por código y no por el modelo. "critical" bloquea generar el CV;
// "important" se pregunta pero no bloquea.
export function computeGaps(p: CandidateProfile): Gap[] {
  return rawGaps(p).filter((g) => g.level === 'critical' || !p.closed.includes(g.key));
}

function rawGaps(p: CandidateProfile): Gap[] {
  const gaps: Gap[] = [];
  if (!p.fullName) gaps.push({ key: 'fullName', level: 'critical', label: 'Tu nombre completo' });
  if (!p.targetRole) gaps.push({ key: 'targetRole', level: 'critical', label: 'El puesto al que apuntas' });
  const complete = p.experiences.some((e) => e.title && e.tasks.length > 0 && (e.dates || e.duration || p.closed.includes('experience_time')));
  if (!complete) {
    // Si ya hay una experiencia casi lista, se nombra la pieza que le falta (si no, el modelo pregunta otras cosas
    // y la entrevista nunca llega a "lista": pasó con quien solo tiene experiencia en casa, sin fechas)
    const near = p.experiences.find((e) => e.title && e.tasks.length > 0);
    gaps.push(
      near
        ? { key: 'experience_time', level: 'critical', label: `Cuánto tiempo o desde cuándo hace "${near.title}" (aproximado vale, ej. "unos 3 años")` }
        : { key: 'experience', level: 'critical', label: 'Una experiencia con puesto, tareas y tiempo' }
    );
  }
  // La ruta la decide el modelo, no la persona: si queda sin definir no bloquea (al generar se usa B, la prudente).
  // Como crítica trababa la entrevista cuando el caso era dudoso (no sabía si tenía contrato).
  if (!p.route) gaps.push({ key: 'route', level: 'important', label: 'Tipo de experiencia (se define sola al conversar)' });
  // Un CV sin forma de contactar a la persona no sirve para postular
  if (!p.phone && !p.email) gaps.push({ key: 'contact', level: 'critical', label: 'Un teléfono (WhatsApp) o correo para que el empleador te contacte' });
  // El empleador mira el inglés y el CV lo declara: sin este dato las recomendaciones terminaban pidiéndolo después
  if (!p.englishLevel) gaps.push({ key: 'englishLevel', level: 'critical', label: 'Tu nivel de inglés (nada, básico, intermedio o avanzado)' });
  if (!p.phone) gaps.push({ key: 'phone', level: 'important', label: 'Un teléfono de contacto' });
  // Muchos empleadores H-2B entrevistan por Microsoft Teams. No bloquea (no todos tienen cuenta), pero se pregunta siempre
  if (!p.teams) gaps.push({ key: 'teams', level: 'important', label: 'Tu cuenta de Microsoft Teams (correo o usuario): las entrevistas por video suelen ser por Teams. Si no la tienes aún, se crea gratis y puedes seguir sin ella' });
  if (!p.city) gaps.push({ key: 'city', level: 'important', label: 'Tu ciudad y país' });
  if (!p.experiences.some((e) => e.tools.length > 0)) {
    gaps.push({ key: 'tools', level: 'important', label: 'Herramientas o equipos que has usado' });
  }
  if (p.experiences.some((e) => e.tasks.length > 0 && !e.autonomy)) {
    gaps.push({ key: 'autonomy', level: 'important', label: 'Qué tan independiente eras en esas tareas' });
  }
  if (!p.availability) gaps.push({ key: 'availability', level: 'important', label: 'Tu disponibilidad (temporada y meses)' });
  if (!p.passport) gaps.push({ key: 'passport', level: 'important', label: 'Si tienes pasaporte vigente (sí o no)' });
  return gaps;
}

// Cada dato del usuario con una referencia estable (e1.t1, e1.o2, e1.r1) para que el CV
// pueda citar de dónde sale cada frase.
export function factIndex(p: CandidateProfile): Map<string, string> {
  const facts = new Map<string, string>();
  for (const e of p.experiences) {
    e.tasks.forEach((t, i) => facts.set(`${e.id}.t${i + 1}`, t));
    e.tools.forEach((t, i) => facts.set(`${e.id}.o${i + 1}`, t));
    e.results.forEach((t, i) => facts.set(`${e.id}.r${i + 1}`, t));
  }
  return facts;
}

// Texto plano con la experiencia tal como la dijo el usuario. Se guarda en base_cv_text
// para que los demás asistentes (correo, entrevista, checklist) sigan funcionando.
export function profileToPlainText(p: CandidateProfile): string {
  return p.experiences
    .map((e) => {
      const head = [e.title, e.company && `en ${e.company}`, (e.dates || e.duration) && `(${e.dates || e.duration})`]
        .filter(Boolean)
        .join(' ');
      const parts = [
        e.tasks.length ? `Tareas: ${e.tasks.join('; ')}.` : '',
        e.tools.length ? `Herramientas: ${e.tools.join(', ')}.` : '',
        e.results.length ? `Resultados: ${e.results.join('; ')}.` : '',
        e.autonomy ? `Nivel: ${e.autonomy}.` : '',
      ].filter(Boolean);
      return `${head}. ${parts.join(' ')}`.trim();
    })
    .join('\n');
}
