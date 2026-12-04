import { describe, expect, it } from 'vitest';
import { estadoEntrega } from '../src/email/bienvenida';

describe('estado de entrega de la bienvenida', () => {
  it('solo marca entregado cuando Resend confirma la llegada', () => {
    expect(estadoEntrega('delivered')).toBe('entregado');
    expect(estadoEntrega('opened')).toBe('entregado');
    expect(estadoEntrega('sent')).toBe('enviado');
    expect(estadoEntrega('delivery_delayed')).toBe('enviado');
    expect(estadoEntrega('bounced')).toBe('rebotado');
    expect(estadoEntrega('complained')).toBe('spam');
    expect(estadoEntrega(undefined)).toBe('enviado');
  });
});
