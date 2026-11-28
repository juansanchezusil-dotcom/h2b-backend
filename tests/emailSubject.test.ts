import { describe, expect, it } from 'vitest';
import { initialSubjects } from '../src/ai/emailSubject';

describe('initialSubjects', () => {
  it('arma el asunto fijo con puesto y nombre', () => {
    expect(initialSubjects('Front Desk Clerk', 'Angie Benites')?.en).toBe('Application for Front Desk Clerk H-2B Position – Angie Benites');
  });

  it('no repite H-2B ni Position si el puesto ya los trae', () => {
    expect(initialSubjects('Cook (H-2B) Position', 'Juan Sanchez')?.en).toBe('Application for Cook H-2B Position – Juan Sanchez');
  });

  it('sin puesto o sin nombre real deja el asunto del modelo', () => {
    expect(initialSubjects('the H-2B position', 'Juan')).toBeNull();
    expect(initialSubjects('Cook', '[Tu nombre]')).toBeNull();
  });
});
