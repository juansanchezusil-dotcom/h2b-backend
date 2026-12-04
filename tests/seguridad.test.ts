import { describe, expect, it } from 'vitest';
import { isAllowedPushEndpoint } from '../src/push/endpoints';
import { firstName } from '../src/email/templates';

describe('direcciones de avisos push', () => {
  it('acepta los servicios conocidos', () => {
    for (const url of [
      'https://fcm.googleapis.com/fcm/send/abc',
      'https://updates.push.services.mozilla.com/wpush/v2/abc',
      'https://web.push.apple.com/abc',
      'https://wns2-bl2p.notify.windows.com/w/?token=abc',
    ]) expect(isAllowedPushEndpoint(url)).toBe(true);
  });

  it('rechaza servidores propios, imitaciones, puertos y http', () => {
    for (const url of [
      'https://evil.example/x',
      'https://fcm.googleapis.com.evil.example/x',
      'https://evilpush.apple.com.example/x',
      'https://fcm.googleapis.com:8443/x',
      'http://fcm.googleapis.com/x',
      'no es una url',
    ]) expect(isAllowedPushEndpoint(url)).toBe(false);
  });
});

describe('saludo de los correos', () => {
  it('usa el primer nombre si son letras', () => {
    expect(firstName('  María José ')).toBe('María');
    expect(firstName("O'Brien")).toBe("O'Brien");
  });

  it('descarta enlaces, dominios y correos', () => {
    for (const nombre of ['https://evil.example', 'evil.example', 'a@b.com', '', null]) expect(firstName(nombre)).toBe('');
  });
});
