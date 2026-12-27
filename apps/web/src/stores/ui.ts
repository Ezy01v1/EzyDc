import type { ReactNode } from 'react';
import { create } from 'zustand';

export type SettingsTab = 'profile' | 'security' | 'voice' | 'notifications' | 'appearance';

interface ConfirmRequest {
  title: string;
  body: ReactNode;
  action: string;
  resolve: (ok: boolean) => void;
}

export interface ToastAction { label: string; run: () => void }

interface UiState {
  /** Pestaña de ajustes abierta; 'menu' es la lista de secciones en móvil. */
  settings: SettingsTab | 'menu' | null;
  confirm: ConfirmRequest | null;
  toast: { id: number; text: string; tone: 'ok' | 'error'; action?: ToastAction } | null;
  set: (p: Partial<Pick<UiState, 'settings' | 'confirm' | 'toast'>>) => void;
}

export const useUi = create<UiState>((set) => ({ settings: null, confirm: null, toast: null, set: (p) => set(p) }));

export const openSettings = (tab: SettingsTab | 'menu' = 'menu') => useUi.getState().set({ settings: tab });

/** Sustituye a window.confirm con la ventana de la app. */
export function confirmAction(req: { title: string; body: ReactNode; action: string }): Promise<boolean> {
  useUi.getState().confirm?.resolve(false);
  return new Promise((resolve) =>
    useUi.getState().set({
      confirm: {
        ...req,
        resolve: (ok) => {
          useUi.getState().set({ confirm: null });
          resolve(ok);
        },
      },
    }),
  );
}

let toastTimer: number | undefined;
export function toast(text: string, tone: 'ok' | 'error' = 'ok', action?: ToastAction) {
  window.clearTimeout(toastTimer);
  useUi.getState().set({ toast: { id: Date.now(), text, tone, action } });
  toastTimer = window.setTimeout(() => useUi.getState().set({ toast: null }), tone === 'error' || action ? 6000 : 3500);
}

export const errorText = (e: unknown, fallback = 'Algo ha fallado. Inténtalo de nuevo.') => (e instanceof Error && e.message ? e.message : fallback);
