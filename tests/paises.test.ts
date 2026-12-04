import { describe, expect, it } from 'vitest';
import { normalizarPais } from '../src/admin/paises';

describe('país de origen', () => {
  it('unifica las formas escritas a mano', () => {
    for (const t of ['Peru', 'Perú ', 'peru']) expect(normalizarPais(t)).toBe('Perú');
    for (const t of ['México ', 'Mexicana ']) expect(normalizarPais(t)).toBe('México');
  });
  it('conserva lo que no reconoce y devuelve null si está vacío', () => {
    expect(normalizarPais(' Marte ')).toBe('Marte');
    expect(normalizarPais('  ')).toBeNull();
  });
});
