import { randomUUID } from 'node:crypto';
import { ConflictException, Injectable, Logger, NotFoundException, type OnModuleDestroy, ServiceUnavailableException } from '@nestjs/common';
import { CALL_RING_MS, type CallOutcome, type IncomingCallDto, type StartCallResult, type UserPublic } from '@ezydc/shared';
import { VoiceService } from '../channels/voice.service';
import { CacheService } from '../core/cache.service';
import { RealtimeService, room } from '../core/realtime.service';
import { MessagesService } from '../messages/messages.service';
import { PushService } from '../push/push.service';

interface Ring { id: string; channelId: string; caller: UserPublic; callee: UserPublic; endsAt: number }

const ringKey = (id: string) => `call:ring:${id}`;
const userKey = (id: string) => `call:user:${id}`;
/** Recién contestada: LiveKit aún no los ve dentro, pero ya están ocupados. */
const joiningKey = (id: string) => `call:joining:${id}`;
const RING_TTL = CALL_RING_MS / 1000 + 15;

/**
 * Llamadas directas entre dos personas. Aquí solo vive el timbre; una vez contestada,
 * la conversación es una sala de LiveKit como cualquier otra.
 * `call:ring:<id>` se consume con take(): contestar, colgar y caducar no pueden ganar a la vez.
 */
@Injectable()
export class CallsService implements OnModuleDestroy {
  private readonly log = new Logger(CallsService.name);
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private turn: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly cache: CacheService,
    private readonly voice: VoiceService,
    private readonly realtime: RealtimeService,
    private readonly messages: MessagesService,
    private readonly push: PushService,
  ) {}

  onModuleDestroy() {
    for (const t of this.timers.values()) clearTimeout(t);
  }

  async start(channelId: string, me: string): Promise<StartCallResult> {
    if (!this.voice.configured) throw new ServiceUnavailableException('El servicio de voz todavía no está configurado');
    const { self, peer } = await this.voice.directPeer(channelId, me);
    const rooms = await this.voice.roomsOf(peer.id);
    if (rooms.includes(channelId)) return { state: 'accepted', id: null };

    const result = await this.exclusive(async (): Promise<StartCallResult> => {
      const mine = await this.ringOf(me);
      if (mine) {
        if (mine.channelId !== channelId) throw new ConflictException('Ya tienes otra llamada en curso');
        if (mine.caller.id === me) return { state: 'ringing', id: mine.id };
        return (await this.answer(mine)) ? { state: 'accepted', id: mine.id } : { state: 'busy', id: null };
      }
      const joining = await this.cache.get<string>(joiningKey(peer.id));
      if (joining === channelId) return { state: 'accepted', id: null };
      if (joining || rooms.length || (await this.ringOf(peer.id))) return { state: 'busy', id: null };

      const ring: Ring = { id: randomUUID(), channelId, caller: self, callee: peer, endsAt: Date.now() + CALL_RING_MS };
      await this.cache.set(ringKey(ring.id), ring, RING_TTL);
      await Promise.all([me, peer.id].map((u) => this.cache.set(userKey(u), ring.id, RING_TTL)));
      const timer = setTimeout(() => void this.expire(ring).catch((e: Error) => this.log.warn(`llamada: ${e.message}`)), CALL_RING_MS);
      timer.unref();
      this.timers.set(ring.id, timer);
      this.realtime.emit(room.user(peer.id), 'CALL_RING', toIncoming(ring));
      const name = self.displayName ?? self.username;
      this.push.notify([peer.id], { channelId, serverId: null }, {
        title: name, body: 'Te está llamando', url: `/channels/@me/${channelId}`, tag: channelId, icon: self.avatarUrl ?? undefined,
      }, CALL_RING_MS / 1000);
      return { state: 'ringing', id: ring.id };
    });
    if (result.state === 'busy') await this.record(channelId, me, peer.id, 'busy', true);
    return result;
  }

  async accept(channelId: string, me: string, id: string): Promise<void> {
    await this.voice.directPeer(channelId, me);
    const ring = await this.cache.get<Ring>(ringKey(id));
    if (!ring || ring.channelId !== channelId || ring.callee.id !== me || !(await this.answer(ring))) throw new NotFoundException('La llamada ya terminó');
  }

  /** Quien llama cancela o quien recibe rechaza. Repetirlo no hace nada. */
  async end(channelId: string, me: string, id: string): Promise<void> {
    const ring = await this.cache.get<Ring>(ringKey(id));
    if (!ring || ring.channelId !== channelId || ![ring.caller.id, ring.callee.id].includes(me) || !(await this.settle(ring))) return;
    const declined = me === ring.callee.id;
    // Quien canceló ya lo sabe: avisarle podría cortar una llamada nueva recién empezada.
    this.realtime.emit(declined ? [room.user(ring.caller.id), room.user(me)] : room.user(ring.callee.id), 'CALL_END', { id, channelId, reason: 'missed' });
    await this.record(channelId, ring.caller.id, ring.callee.id, 'missed', !declined);
  }

  /** Llamada que te está sonando (al abrir la app desde la notificación o reconectar). */
  async current(me: string): Promise<IncomingCallDto | null> {
    const ring = await this.ringOf(me);
    return ring && ring.callee.id === me && ring.endsAt > Date.now() ? toIncoming(ring) : null;
  }

  private async ringOf(userId: string): Promise<Ring | null> {
    const id = await this.cache.get<string>(userKey(userId));
    return id ? this.cache.get<Ring>(ringKey(id)) : null;
  }

  /** Cierra el timbre una sola vez; false si otro se adelantó. */
  private async settle(ring: Ring): Promise<boolean> {
    if (!(await this.cache.take<Ring>(ringKey(ring.id)))) return false;
    clearTimeout(this.timers.get(ring.id));
    this.timers.delete(ring.id);
    await this.cache.del(userKey(ring.caller.id), userKey(ring.callee.id));
    return true;
  }

  private async answer(ring: Ring): Promise<boolean> {
    if (!(await this.settle(ring))) return false;
    const people = [ring.caller.id, ring.callee.id];
    await Promise.all(people.map((u) => this.cache.set(joiningKey(u), ring.channelId, 8)));
    this.realtime.emit(people.map(room.user), 'CALL_END', { id: ring.id, channelId: ring.channelId, reason: 'accepted' });
    return true;
  }

  private async expire(ring: Ring): Promise<void> {
    if (!(await this.settle(ring))) return;
    this.realtime.emit([room.user(ring.caller.id), room.user(ring.callee.id)], 'CALL_END', { id: ring.id, channelId: ring.channelId, reason: 'missed' });
    await this.record(ring.channelId, ring.caller.id, ring.callee.id, 'missed', true);
  }

  private record(channelId: string, callerId: string, calleeId: string, outcome: CallOutcome, notify: boolean) {
    return this.messages.recordCall(channelId, callerId, calleeId, outcome, notify);
  }

  /** Dos llamadas a la vez no pueden ver ambas a la misma persona libre. */
  private exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.turn.then(fn, fn);
    this.turn = run.catch(() => {});
    return run;
  }
}

const toIncoming = (r: Ring): IncomingCallDto => ({ id: r.id, channelId: r.channelId, from: r.caller, expiresInMs: Math.max(0, r.endsAt - Date.now()) });
