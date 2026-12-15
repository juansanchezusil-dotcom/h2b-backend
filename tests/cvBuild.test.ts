// Lo que protege a los CV de datos inventados: si algo de esto se rompe, un CV podría exagerar a la persona.
import { describe, expect, it } from 'vitest';
import { buildVerifiedCv, cvToText } from '../src/ai/cv/build';
import { computeGaps, emptyProfile, mergeProfile, mergeProfileDetailed } from '../src/ai/cv/profile';
import type { CandidateProfile } from '../src/ai/cv/types';

function profile(over: Partial<CandidateProfile> = {}): CandidateProfile {
  return {
    ...emptyProfile(),
    fullName: 'Carlos Ajú',
    phone: '+502 5555 7788',
    targetRole: 'Construction laborer',
    englishLevel: 'básico',
    route: 'A',
    experiences: [
      {
        id: 'e1', kind: 'formal', autonomy: 'ayudaba', supervision: '', title: 'Ayudante de albañil',
        company: 'Constructora Pérez', location: 'Quetzaltenango', dates: '2021 - 2024', duration: '3 años',
        tasks: ['Mezclaba concreto', 'Cargaba material'], tools: ['Pala', 'Carretilla'], results: [],
      },
    ],
    ...over,
  };
}

const model = (bullets: { text: string; refs: string[] }[], summary = 'Construction helper with experience.') => ({
  summary,
  headline_en: 'Construction Laborer',
  experiences: [{ id: 'e1', title_en: "Mason's Helper", dates_en: '2021 - 2024', bullets }],
  skills: ['Concrete mixing'],
});

describe('buildVerifiedCv', () => {
  it('descarta bullets sin referencias válidas', () => {
    const { cv, removed } = buildVerifiedCv(profile(), model([
      { text: 'Mixed concrete for block walls.', refs: ['e1.t1'] },
      { text: 'Operated heavy machinery.', refs: [] },
      { text: 'Poured foundations.', refs: ['e9.t1'] },
    ]));
    expect(cv.experiences[0].bullets.map((b) => b.text)).toEqual(['Mixed concrete for block walls.']);
    expect(removed).toBe(2);
  });

  it('descarta números que la persona no dio', () => {
    const { cv } = buildVerifiedCv(profile(), model([
      { text: 'Mixed 40 bags of concrete per day.', refs: ['e1.t1'] },
      { text: 'Loaded materials.', refs: ['e1.t2'] },
    ]));
    expect(cvToText(cv)).not.toContain('40');
  });

  it('no deja verbos de liderazgo si la persona no enseñaba ni supervisaba', () => {
    const { cv } = buildVerifiedCv(profile(), model(
      [{ text: 'Supervised the concrete crew.', refs: ['e1.t1'] }, { text: 'Loaded materials.', refs: ['e1.t2'] }],
      'Led a team of workers. Construction helper with experience.'
    ));
    const text = cvToText(cv);
    expect(text).not.toMatch(/supervised|led a team/i);
    expect(text).toContain('Loaded materials.');
  });

  it('el nombre y la empresa salen del perfil, no del modelo', () => {
    const { cv } = buildVerifiedCv(profile(), { ...model([{ text: 'Loaded materials.', refs: ['e1.t2'] }]), fullName: 'Otro Nombre' });
    expect(cvToText(cv)).toContain('CARLOS AJÚ');
    expect(cvToText(cv)).toContain('Constructora Pérez');
  });

  it.each([
    ['básico', 'English: Basic'],
    ['Básico (aprendido en la escuela, casi no lo usa)', 'English: Basic'],
    ['intermedio', 'English: Intermediate'],
    ['me defiendo, nivel avanzado', 'English: Advanced'],
  ])('traduce el nivel de inglés "%s"', (level, expected) => {
    const { cv } = buildVerifiedCv(profile({ englishLevel: level }), model([{ text: 'Loaded materials.', refs: ['e1.t2'] }]));
    expect(cv.languages).toContain(expected);
  });

  it.each(['nada', 'Nada (no habla inglés)', 'ninguno', 'algo raro'])('no pone inglés en español en el CV ("%s")', (level) => {
    const { cv } = buildVerifiedCv(profile({ englishLevel: level }), model([{ text: 'Loaded materials.', refs: ['e1.t2'] }]));
    expect(cv.languages.join(' ')).not.toMatch(/english/i);
    expect(cv.languages).toContain('Spanish: Native');
  });
});

describe('formato del CV', () => {
  const withTitle = (title_en: string, over: Partial<CandidateProfile['experiences'][0]> = {}) => {
    const base = profile();
    const p = { ...base, experiences: [{ ...base.experiences[0], ...over }] };
    return buildVerifiedCv(p, { experiences: [{ id: 'e1', title_en }] }).cv.experiences[0];
  };

  it('quita del cargo la empresa y el lugar, aunque cambie el acento', () => {
    const exp = withTitle('Self-Employed Gardener, Saltillo, Coahuila, Mexico', {
      kind: 'informal', company: '', location: 'Saltillo, Coahuila, México',
    });
    expect(exp.heading).toBe('Self-Employed Gardener');
    const formal = withTitle('Crew Worker, Constructora Perez, Quetzaltenango');
    expect(formal.subtitle).toBe('Crew Worker');
  });

  it('conserva la coma que es parte del cargo', () => {
    expect(withTitle('Cook, Line and Prep').subtitle).toBe('Cook, Line and Prep');
  });

  it('separa la disponibilidad del pasaporte con un punto', () => {
    const p = profile({ availability: 'marzo a noviembre', passport: 'yes' });
    const { cv } = buildVerifiedCv(p, { availability_en: 'Available from March to November' });
    expect(cv.availability).toBe('Available from March to November. Valid passport: Yes.');
  });
});

describe('suavizar "managed"', () => {
  it('quien no lidera maneja, no dirige: en el resumen y en las viñetas', () => {
    const { cv } = buildVerifiedCv(profile(), {
      summary: 'Helper managing materials on site. Managed concrete mixing.',
      experiences: [{ id: 'e1', title_en: "Mason's Helper", bullets: [{ text: 'Managed materials delivery to the crew.', refs: ['e1.t1'] }] }],
    });
    expect(cv.summary).toBe('Helper handling materials on site. Handled concrete mixing.');
    expect(cv.experiences[0].bullets[0].text).toBe('Handled materials delivery to the crew.');
  });
});

describe('computeGaps', () => {
  const critical = (p: CandidateProfile) => computeGaps(p).filter((g) => g.level === 'critical').map((g) => g.key);

  it('un perfil completo no tiene faltantes críticos', () => {
    expect(critical(profile())).toEqual([]);
  });

  it('exige un teléfono o correo', () => {
    expect(critical(profile({ phone: '' }))).toContain('contact');
    expect(critical(profile({ phone: '', email: 'a@b.com' }))).not.toContain('contact');
  });

  it('la ruta sin definir no bloquea (la decide el modelo, no la persona)', () => {
    expect(critical(profile({ route: '' }))).not.toContain('route');
  });

  it('exige el nivel de inglés', () => {
    expect(critical(profile({ englishLevel: '' }))).toContain('englishLevel');
  });

  it('si la persona no recuerda el tiempo, se cierra ese dato y ya no bloquea', () => {
    const p = profile({ closed: ['experience_time'] });
    p.experiences[0] = { ...p.experiences[0], dates: '', duration: '' };
    expect(critical(p)).not.toContain('experience_time');
    expect(computeGaps(p).some((g) => g.key === 'experience_time')).toBe(false);
  });

  it('el perfil sin Teams lo pregunta como importante, no crítico', () => {
    const gap = computeGaps(profile({ teams: '' })).find((g) => g.key === 'teams');
    expect(gap?.level).toBe('important');
    expect(computeGaps(profile({ teams: 'ana@outlook.com' })).some((g) => g.key === 'teams')).toBe(false);
  });

  it('si a la experiencia solo le falta el tiempo, lo pide por su nombre', () => {
    const p = profile();
    p.experiences[0] = { ...p.experiences[0], dates: '', duration: '' };
    const gap = computeGaps(p).find((g) => g.key === 'experience_time');
    expect(gap?.level).toBe('critical');
    expect(gap?.label).toContain('Ayudante de albañil');
  });
});

describe('datos cerrados', () => {
  const keysOf = (p: CandidateProfile) => computeGaps(p).map((gap) => gap.key);

  it('no vuelve a pedir un dato opcional que la persona ya contestó o rechazó', () => {
    expect(keysOf(emptyProfile())).toContain('passport');
    const closed = mergeProfile(emptyProfile(), { closed: ['passport', 'tools'] });
    expect(keysOf(closed)).not.toContain('passport');
    expect(keysOf(closed)).not.toContain('tools');
  });

  it('los datos críticos nunca se dan por cerrados', () => {
    const closed = mergeProfile(emptyProfile(), { closed: ['fullName', 'experience'] });
    expect(keysOf(closed)).toContain('fullName');
    expect(keysOf(closed)).toContain('experience');
  });
});

describe('mergeProfile', () => {
  it('agrega datos a la misma experiencia por id sin duplicarla', () => {
    const merged = mergeProfile(profile(), { experiences: [{ id: 'e1', tools: ['Nivel'] }] });
    expect(merged.experiences).toHaveLength(1);
    expect(merged.experiences[0].tools).toContain('Nivel');
  });

  const eight = () =>
    mergeProfile(emptyProfile(), {
      experiences: Array.from({ length: 8 }, (_, i) => ({ id: `e${i + 1}`, title: `Cook ${i + 1}`, tasks: ['prep'] })),
    });

  it('con 8 experiencias no agrega una novena y avisa cuál quedó fuera', () => {
    const { profile: p, overflow } = mergeProfileDetailed(eight(), { experiences: [{ id: 'e9', title: 'Jefe de fríos', company: 'Hilton', tasks: ['eventos'] }] });
    expect(p.experiences).toHaveLength(8);
    expect(overflow).toEqual(['Jefe de fríos en Hilton']);
  });

  it('saca la experiencia elegida y entra la nueva en el mismo turno', () => {
    const { profile: p, overflow } = mergeProfileDetailed(eight(), {
      remove_experience_ids: ['e3'],
      experiences: [{ id: 'e9', title: 'Jefe de fríos', company: 'Hilton', tasks: ['eventos'] }],
    });
    expect(overflow).toEqual([]);
    expect(p.experiences.map((e) => e.title)).not.toContain('Cook 3');
    expect(p.experiences.map((e) => e.company)).toContain('Hilton');
  });

  it('guarda pedidos de redacción y reemplaza educación cuando se pide corregirla', () => {
    const base = mergeProfile(emptyProfile(), { education: ['Gastronomía en Instituto X'], skills: ['HACCP'] });
    const p = mergeProfile(base, {
      preferences: ['En el perfil nombra los hoteles, primero Astrid & Gastón'],
      education: ['Gastronomía'],
      replace_lists: ['education'],
    });
    expect(p.education).toEqual(['Gastronomía']);
    expect(p.skills).toEqual(['HACCP']);
    expect(p.preferences).toHaveLength(1);
    // sin replace_lists se suma, no se reemplaza
    expect(mergeProfile(base, { education: ['Hotel Management'] }).education).toHaveLength(2);
  });
});
