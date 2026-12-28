import { contextBridge, ipcRenderer } from 'electron';

declare const __VERSION__: string;

// Mismo contrato que DesktopBridge en apps/web/src/lib/desktop.ts.
contextBridge.exposeInMainWorld('ezydc', {
  version: __VERSION__,
  listSources: () => ipcRenderer.invoke('screen:list'),
  chooseSource: (id: string, audio: boolean) => ipcRenderer.invoke('screen:choose', id, audio),
  focus: () => ipcRenderer.send('window:focus'),
  inactiveMiniWindow: true,
  ...(process.platform === 'win32' ? {
    setPtt: (code: string | null) => ipcRenderer.invoke('ptt:set', code),
    onPtt: (fn: (held: boolean) => void) => {
      const listener = (_e: unknown, held: boolean) => fn(held);
      ipcRenderer.on('ptt:held', listener);
      return () => { ipcRenderer.off('ptt:held', listener); };
    },
  } : {}),
  onHidden: (fn: (hidden: boolean) => void) => {
    const listener = (_e: unknown, hidden: boolean) => fn(hidden);
    ipcRenderer.on('window:hidden', listener);
    return () => { ipcRenderer.off('window:hidden', listener); };
  },
});
