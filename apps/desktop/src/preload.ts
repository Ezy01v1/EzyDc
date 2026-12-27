import { contextBridge, ipcRenderer } from 'electron';

declare const __VERSION__: string;

// Mismo contrato que DesktopBridge en apps/web/src/lib/desktop.ts.
contextBridge.exposeInMainWorld('ezydc', {
  version: __VERSION__,
  listSources: () => ipcRenderer.invoke('screen:list'),
  chooseSource: (id: string, audio: boolean) => ipcRenderer.invoke('screen:choose', id, audio),
  focus: () => ipcRenderer.send('window:focus'),
  onHidden: (fn: (hidden: boolean) => void) => {
    const listener = (_e: unknown, hidden: boolean) => fn(hidden);
    ipcRenderer.on('window:hidden', listener);
    return () => { ipcRenderer.off('window:hidden', listener); };
  },
});
