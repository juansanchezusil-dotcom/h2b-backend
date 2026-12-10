import { describe, expect, it } from 'vitest';
import { retoDia, retoInicioMs, semanaDelAviso } from '../src/admin/reto';

const DAY = 24 * 60 * 60 * 1000;
const inicio = Date.UTC(2026, 11, 12, 15);

describe('calendario del Reto', () => {
  it('sin fecha de inicio el Reto no ha empezado', () => {
    expect(retoInicioMs(null)).toBeNull();
    expect(retoInicioMs('no es una fecha')).toBeNull();
    expect(retoDia(inicio, null)).toBeNull();
    expect(semanaDelAviso(inicio, null)).toBeNull();
  });

  it('lee la fecha que fija la base y cuenta los días desde ahí', () => {
    const ms = retoInicioMs('2026-12-12T15:00:00.000Z');
    expect(ms).toBe(inicio);
    expect(retoDia(inicio, ms)).toBe(0);
    expect(retoDia(inicio + 30 * DAY, ms)).toBe(30);
  });

  it('el aviso semanal: semana 1, 2 y 3, y nada después', () => {
    const at = (d: number) => semanaDelAviso(inicio + d * DAY + 3 * 60 * 60 * 1000, inicio)?.semana ?? null;
    expect(at(0)).toBe(1);
    expect(at(6)).toBe(1);
    expect(at(7)).toBe(2);
    expect(at(13)).toBe(2);
    expect(at(14)).toBe(3);
    expect(at(20)).toBe(3);
    expect(at(21)).toBeNull();
  });
});
