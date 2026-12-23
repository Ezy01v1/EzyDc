import { useCallback, useEffect, useState } from 'react';

export interface Devices { inputs: MediaDeviceInfo[]; outputs: MediaDeviceInfo[]; cameras: MediaDeviceInfo[] }
const EMPTY: Devices = { inputs: [], outputs: [], cameras: [] };

/** Elegir altavoz depende del navegador (Safari y Firefox antiguos no lo permiten). */
export const canPickOutput = typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype;

/** Los nombres de los dispositivos solo llegan después de conceder permiso. */
export function useDevices() {
  const [devices, setDevices] = useState(EMPTY);
  const refresh = useCallback(async () => {
    const list = await navigator.mediaDevices?.enumerateDevices().catch(() => []);
    const of = (kind: MediaDeviceKind) => (list ?? []).filter((d) => d.kind === kind && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications');
    setDevices({ inputs: of('audioinput'), outputs: of('audiooutput'), cameras: of('videoinput') });
  }, []);
  useEffect(() => {
    void refresh();
    navigator.mediaDevices?.addEventListener('devicechange', refresh);
    return () => navigator.mediaDevices?.removeEventListener('devicechange', refresh);
  }, [refresh]);
  return { ...devices, refresh };
}

export function mediaError(e: unknown, what: 'micrófono' | 'cámara'): string {
  const name = e instanceof DOMException ? e.name : '';
  if (name === 'NotAllowedError') return `El navegador no tiene permiso para usar ${what === 'cámara' ? 'la cámara' : 'el micrófono'}. Actívalo en el candado de la barra de direcciones.`;
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return `No encontramos ${what === 'cámara' ? 'ninguna cámara' : 'ningún micrófono'}.`;
  if (name === 'NotReadableError') return `Otra aplicación está usando ${what === 'cámara' ? 'la cámara' : 'el micrófono'}.`;
  return `No se pudo usar ${what === 'cámara' ? 'la cámara' : 'el micrófono'}.`;
}
