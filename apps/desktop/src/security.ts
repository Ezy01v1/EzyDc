const originOf = (url: string): string | null => {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
};

/** ¿Es una página de la propia web de ezyDC? */
export const isAppUrl = (url: string, appOrigin: string): boolean => originOf(url) === appOrigin;

/** Solo enlaces normales salen al navegador: nunca file:, ms-settings: ni otros protocolos del sistema. */
export const isExternalUrl = (url: string): boolean => {
  try {
    return ['https:', 'http:', 'mailto:'].includes(new URL(url).protocol);
  } catch {
    return false;
  }
};

const PERMISSIONS = new Set(['media', 'display-capture', 'notifications', 'fullscreen', 'speaker-selection', 'clipboard-sanitized-write']);

/** Micrófono, cámara, pantalla y avisos, y solo para la web de ezyDC. */
export const isAllowedPermission = (permission: string, requester: string, appOrigin: string): boolean => PERMISSIONS.has(permission) && isAppUrl(requester, appOrigin);
