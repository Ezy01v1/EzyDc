import type { DmChannelDto, MemberDto, MessageDto, Page, ReadStatesResponse, ServerListItem, ServerToClientEvents, ThreadDto } from '@ezydc/shared';
import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router';
import { api } from '../../lib/api';
import { desktopNotice } from '../../lib/desktop';
import { displayName } from '../../lib/format';
import { qk } from '../../lib/queryClient';
import { getVisibleChannels, getSocket } from '../../lib/socket';
import { localAck, localMention, refreshServerBadges } from '../../lib/unread';
import { useAuth } from '../../stores/auth';
import { useLive } from '../../stores/live';
import { receiveCallEnd, receiveRing, syncRing } from '../../stores/ring';
import { toast } from '../../stores/ui';
import { emojisKey } from '../../lib/emoji';
import { receiveMusic } from './call/music';
import { syncActivity } from './messageSync';
import { playSound } from '../../lib/sounds';
import { applyReaction, lastConfirmedId, patchMessage, removeMessage, upsertMessage } from './messageCache';

const SERVER_EVENTS = [
  'MESSAGE_CREATE',
  'MESSAGE_UPDATE',
  'MESSAGE_DELETE',
  'CHANNEL_ACTIVITY',
  'CHANNEL_CREATE',
  'CHANNEL_UPDATE',
  'CHANNEL_DELETE',
  'CHANNELS_REORDER',
  'MEMBER_ADD',
  'MEMBER_REMOVE',
  'TYPING_START',
  'PRESENCE_UPDATE',
  'ROLES_UPDATE',
  'MEMBER_UPDATE',
  'MENTION_CREATE',
  'NOTICE',
  'RELATIONSHIP_UPDATE',
  'CHANNEL_ACK',
  'DM_CHANNELS_UPDATE',
  'MESSAGE_REACTION_ADD',
  'MESSAGE_REACTION_REMOVE',
  'EMOJIS_UPDATE',
  'MESSAGE_EMBEDS_UPDATE',
  'MUSIC_UPDATE',
  'CALL_RING',
  'CALL_END',
] as const satisfies readonly (keyof ServerToClientEvents)[];

let overviewTimer: number | undefined;
/** Bandeja y portada: se recargan agrupadas, solo si están en pantalla. */
function refreshOverviews(qc: QueryClient, serverId: string | null) {
  window.clearTimeout(overviewTimer);
  overviewTimer = window.setTimeout(() => {
    void qc.invalidateQueries({ queryKey: qk.inbox });
    if (serverId) void qc.invalidateQueries({ queryKey: qk.overview(serverId) });
  }, 1200);
}

/** Conecta el socket y traduce eventos a la caché de TanStack Query / stores. */
export function useRealtime(): void {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { serverId } = useParams();
  const me = useAuth((s) => s.user?.id);
  const go = useRef(navigate);
  go.current = navigate;

  useEffect(() => {
    const s = getSocket();
    const live = useLive.getState();
    let hadConnected = false;

    const onConnect = async () => {
      live.set({ connected: true, everConnected: true });
      void syncRing().catch(() => {});
      if (!hadConnected) {
        hadConnected = true;
        return;
      }
      live.clearPresence(); // pudo cambiar mientras no había conexión; se vuelve a pedir abajo
      // Reconexión: sincronización INCREMENTAL del canal visible (solo lo que falta)…
      const visible = getVisibleChannels();
      for (const ch of visible) {
        const after = ch ? lastConfirmedId(qc, ch) : undefined;
        if (ch && after) {
          try {
            const missed = await api<MessageDto[]>(`/channels/${ch}/messages?after=${after}&limit=100`);
            missed.forEach((m) => upsertMessage(qc, m));
            if (missed.length === 100) await qc.resetQueries({ queryKey: qk.messages(ch) });
          } catch {
            /* se reintentará en la próxima reconexión */
          }
        }
      }
      // …y el resto de canales cacheados se descarta (se recargan al abrirlos).
      qc.removeQueries({ queryKey: ['messages'], predicate: (q) => !visible.includes(String(q.queryKey[1])) });
      void qc.invalidateQueries({ queryKey: qk.servers });
      void qc.invalidateQueries({ queryKey: ['server'] });
      void qc.invalidateQueries({ queryKey: ['members'] });
      void qc.invalidateQueries({ queryKey: qk.readStates });
      void qc.invalidateQueries({ queryKey: qk.dms });
      void qc.invalidateQueries({ queryKey: qk.inbox });
      void qc.invalidateQueries({ queryKey: ['overview'] });
      void qc.invalidateQueries({ queryKey: ['music'] });
    };
    const onDisconnect = () => live.set({ connected: false });

    s.on('connect', onConnect);
    s.on('disconnect', onDisconnect);
    if (s.connected) void onConnect();

    s.on('MESSAGE_CREATE', (m) => {
      upsertMessage(qc, m);
      if (m.author) useLive.getState().clearTyping(m.channelId, m.author.id);
    });
    s.on('MESSAGE_UPDATE', (m) => patchMessage(qc, m.channelId, m.id, m));
    s.on('MESSAGE_DELETE', (m) => removeMessage(qc, m.channelId, m.id));
    s.on('MESSAGE_EMBEDS_UPDATE', (p) => patchMessage(qc, p.channelId, p.id, { embeds: p.embeds }));
    s.on('MESSAGE_REACTION_ADD', (p) =>
      applyReaction(qc, p.channelId, p.messageId, p.emoji, true, p.userId === useAuth.getState().user?.id, { url: p.url, name: p.name }),
    );
    s.on('MESSAGE_REACTION_REMOVE', (p) =>
      applyReaction(qc, p.channelId, p.messageId, p.emoji, false, p.userId === useAuth.getState().user?.id),
    );
    s.on('CALL_RING', (call) => {
      receiveRing(call);
      if (useAuth.getState().user?.status === 'DND') return;
      desktopNotice({ title: displayName(call.from), body: 'Te está llamando', tag: call.channelId, onOpen: () => {} });
    });
    s.on('CALL_END', (p) => receiveCallEnd(p, (path) => void go.current(path)));
    s.on('MUSIC_UPDATE', (p) => receiveMusic(qc, p));
    s.on('EMOJIS_UPDATE', () => void qc.invalidateQueries({ queryKey: emojisKey }));
    s.on('CHANNEL_ACTIVITY', (p) => {
      void syncActivity(qc, p.channelId, p.messageId, getVisibleChannels().includes(p.channelId), (after) =>
        api<MessageDto[]>(`/channels/${p.channelId}/messages?after=${after}&limit=100`),
      ).catch(() => {});
      const newReply = (t: ThreadDto): ThreadDto =>
        t.lastMessageId === p.messageId ? t : { ...t, lastMessageId: p.messageId, ...(t.replies === undefined ? {} : { replies: t.replies + 1 }) };
      qc.setQueryData<ThreadDto>(['thread', p.channelId], (d) => d && newReply(d));
      qc.setQueriesData<ThreadDto[]>({ queryKey: ['threads'] }, (d) => d?.map((t) => (t.id === p.channelId ? newReply(t) : t)));
      const mine = p.authorId === useAuth.getState().user?.id;
      const viewing = getVisibleChannels().includes(p.channelId) && document.hasFocus();
      if (p.serverId) {
        qc.setQueryData(qk.server(p.serverId), (d: { channels: { id: string; lastMessageId: string | null }[] } | undefined) =>
          d ? { ...d, channels: d.channels.map((c) => (c.id === p.channelId ? { ...c, lastMessageId: p.messageId } : c)) } : d,
        );
        if (!mine && !viewing) {
          qc.setQueryData<ServerListItem[]>(qk.servers, (l) => l?.map((x) => (x.id === p.serverId ? { ...x, unread: true } : x)));
          refreshServerBadges(); // respeta silenciados y permisos (se calcula en el servidor)
        }
      } else {
        // DM: se mueve arriba de la lista; si no la conocemos (nueva o reabierta), se recarga.
        let known = false;
        qc.setQueryData<DmChannelDto[]>(qk.dms, (l) => {
          const ch = l?.find((c) => c.id === p.channelId);
          if (!l || !ch) return l;
          known = true;
          return [{ ...ch, lastMessageId: p.messageId }, ...l.filter((c) => c.id !== p.channelId)];
        });
        if (!known) void qc.invalidateQueries({ queryKey: qk.dms });
      }
      refreshOverviews(qc, p.serverId);
      if (mine) localAck(p.channelId, p.messageId);
    });
    s.on('MENTION_CREATE', (p) => {
      const viewing = getVisibleChannels().includes(p.channelId) && document.hasFocus();
      if (!viewing) localMention(p.channelId, p.serverId);
    });
    s.on('NOTICE', (p) => {
      const settings = qc.getQueryData<ReadStatesResponse>(qk.readStates)?.settings ?? [];
      const quiet = settings.some((x) => (x.targetId === p.channelId || x.targetId === p.serverId) && (x.muted || x.level === 'NONE'));
      if (quiet || useAuth.getState().user?.status === 'DND') return;
      if (getVisibleChannels().includes(p.channelId) && document.hasFocus()) return; // ya lo está viendo
      playSound('message');
      if (document.hasFocus()) toast(`${p.title}: ${p.body}`, 'ok', { label: 'Abrir', run: () => void go.current(p.url) });
      desktopNotice({ title: p.title, body: p.body, tag: p.channelId, onOpen: () => void go.current(p.url) });
    });
    s.on('RELATIONSHIP_UPDATE', ({ user, type }) => {
      void qc.invalidateQueries({ queryKey: qk.relationships });
      void qc.invalidateQueries({ queryKey: ['contacts'] });
      if (!type) return;
      const text = type === 'FRIEND' ? `${displayName(user)} aceptó tu solicitud de amistad` : `${displayName(user)} te envió una solicitud de amistad`;
      toast(text);
      if (useAuth.getState().user?.status !== 'DND') desktopNotice({ title: 'ezyDC', body: text, tag: `friend:${user.id}`, onOpen: () => void go.current('/amigos') });
    });
    s.on('CHANNEL_ACK', (p) => {
      localAck(p.channelId, p.messageId);
      refreshServerBadges();
    });
    s.on('DM_CHANNELS_UPDATE', () => void qc.invalidateQueries({ queryKey: qk.dms }));
    const refreshServer = (sid: string | null) => sid && void qc.invalidateQueries({ queryKey: qk.server(sid) });
    s.on('CHANNEL_CREATE', (c) => { refreshServer(c.serverId); if (c.type === 'THREAD') void qc.invalidateQueries({ queryKey: ['threads', c.parentId] }); });
    s.on('CHANNEL_UPDATE', (c) => { refreshServer(c.serverId); if (c.type === 'THREAD') { void qc.invalidateQueries({ queryKey: ['threads', c.parentId] }); void qc.invalidateQueries({ queryKey: ['thread', c.id] }); } });
    s.on('CHANNEL_DELETE', (c) => refreshServer(c.serverId));
    s.on('CHANNELS_REORDER', (p) => refreshServer(p.serverId));
    s.on('MEMBER_ADD', (p) => void qc.invalidateQueries({ queryKey: qk.members(p.serverId) }));
    s.on('MEMBER_REMOVE', (p) => void qc.invalidateQueries({ queryKey: qk.members(p.serverId) }));
    s.on('TYPING_START', (p) => {
      if (p.userId !== useAuth.getState().user?.id) useLive.getState().setTyping(p.channelId, p.userId, p.username);
    });
    s.on('PRESENCE_UPDATE', (p) => useLive.getState().setPresence(p.userId, p.status));
    // Permisos cambiados: el detalle trae canales visibles y permisos efectivos recalculados.
    s.on('ROLES_UPDATE', (p) => {
      void qc.invalidateQueries({ queryKey: ['thread'] });
      void qc.invalidateQueries({ queryKey: ['threads'] });
      void qc.invalidateQueries({ queryKey: qk.server(p.serverId) });
      void qc.invalidateQueries({ queryKey: qk.members(p.serverId) });
      void qc.invalidateQueries({ queryKey: ['overwrites'] });
    });
    s.on('MEMBER_UPDATE', (p) => {
      qc.setQueryData<Page<MemberDto>>(qk.members(p.serverId), (d) =>
        d ? { ...d, items: d.items.map((m) => (m.user.id === p.userId ? { ...m, roleIds: p.roleIds } : m)) } : d,
      );
      if (p.userId === useAuth.getState().user?.id) void qc.invalidateQueries({ queryKey: qk.server(p.serverId) });
    });

    // Latencia del WebSocket (presupuesto: < 100 ms).
    const ping = () => {
      if (!s.connected) return;
      const t0 = performance.now();
      s.emit('sys:ping', () => useLive.getState().set({ latencyMs: Math.round(performance.now() - t0) }));
    };
    const pingTimer = window.setInterval(ping, 30_000);
    s.on('connect', ping);

    return () => {
      window.clearInterval(pingTimer);
      s.off('connect', onConnect);
      s.off('connect', ping);
      s.off('disconnect', onDisconnect);
      // Los eventos del servidor solo los escucha este hook: se pueden quitar por nombre.
      for (const ev of SERVER_EVENTS) s.off(ev);
    };
  }, [qc]);

  // SERVER_DELETE necesita el servidor actual: listener aparte.
  useEffect(() => {
    const s = getSocket();
    const onDelete = (p: { id: string }) => {
      qc.setQueryData<ServerListItem[]>(qk.servers, (list) => list?.filter((x) => x.id !== p.id));
      qc.removeQueries({ queryKey: qk.server(p.id) });
      if (p.id === serverId) navigate('/channels', { replace: true });
    };
    s.on('SERVER_DELETE', onDelete);
    return () => {
      s.off('SERVER_DELETE', onDelete);
    };
  }, [qc, navigate, serverId, me]);
}
