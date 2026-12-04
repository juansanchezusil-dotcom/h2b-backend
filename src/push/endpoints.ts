// El servidor envía un POST a la dirección que registra el navegador: solo se aceptan los servicios de avisos
// conocidos, para que nadie lo apunte a un servidor propio que no responda y frene el envío a los demás.
const HOSTS = ['fcm.googleapis.com', 'android.googleapis.com', 'push.services.mozilla.com', 'push.apple.com', 'notify.windows.com'];

export function isAllowedPushEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return url.protocol === 'https:' && !url.port && HOSTS.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`));
  } catch {
    return false;
  }
}
