import { describe, expect, it } from 'vitest';
import { minExperienceMonths } from '../src/scrapers/seasonalJobs';

describe('experiencia mínima de la oferta (DOL)', () => {
  it('lee los meses que informa el DOL', () => {
    expect(minExperienceMonths('0')).toBe(0);
    expect(minExperienceMonths('3')).toBe(3);
    expect(minExperienceMonths(12)).toBe(12);
  });
  it('si no hay dato devuelve null, no 0', () => {
    expect(minExperienceMonths(null)).toBeNull();
    expect(minExperienceMonths(undefined)).toBeNull();
    expect(minExperienceMonths('')).toBeNull();
    expect(minExperienceMonths('varios')).toBeNull();
    expect(minExperienceMonths('-2')).toBeNull();
  });
});
