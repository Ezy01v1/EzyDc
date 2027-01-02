import type { UserPublic } from './types';

/** Cuánto suena una llamada directa antes de darla por no contestada. */
export const CALL_RING_MS = 30_000;

/** Texto guardado en los mensajes de tipo CALL; la web lo traduce según quién mira. */
export const CALL_TEXT = { missed: 'Llamada perdida', busy: 'Llamada perdida: estaba en otra llamada' } as const;
export type CallOutcome = keyof typeof CALL_TEXT;

export interface IncomingCallDto {
  id: string;
  channelId: string;
  from: UserPublic;
  expiresInMs: number;
}

/** `accepted`: la otra persona ya está dentro o te estaba llamando a la vez. */
export interface StartCallResult {
  state: 'ringing' | 'busy' | 'accepted';
  id: string | null;
}
