import { hasPermission, type MemberDto, type Page, Permission, type ServerDetail, type ThreadDto } from '@ezydc/shared';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import type { ChatContext } from '../features/app/chat/chatContext';
import { api } from './api';
import { qk } from './queryClient';

const NO_PERMS = 0n;

/** Datos y permisos para pintar el chat de un canal (o de un hilo, con los permisos de su canal padre). */
export function useServerChat(serverId: string | null, channelId: string | undefined, openThread?: (messageId?: string) => void) {
  const server = useQuery({
    queryKey: qk.server(serverId ?? ''),
    queryFn: () => api<ServerDetail>(`/servers/${serverId}`),
    enabled: !!serverId,
  });
  // Misma consulta que la lista de miembros (caché compartida): alimenta el autocompletado de @menciones.
  const members = useQuery({
    queryKey: qk.members(serverId ?? ''),
    queryFn: () => api<Page<MemberDto>>(`/servers/${serverId}/members?limit=1000`),
    enabled: !!serverId,
    staleTime: 60_000,
  });
  const canReadHistory = !!openThread && !!channelId && hasPermission(BigInt(server.data?.channelPermissions[channelId] ?? '0'), Permission.READ_MESSAGE_HISTORY) && ['TEXT', 'ANNOUNCEMENT'].includes(server.data?.channels.find((c) => c.id === channelId)?.type ?? '');
  const threadList = useQuery({ queryKey: ['threads', channelId], queryFn: () => api<ThreadDto[]>(`/channels/${channelId}/threads`), enabled: canReadHistory });
  const threads = useMemo(() => new Map((threadList.data ?? []).flatMap((t) => (t.starterMessageId ? [[t.starterMessageId, t] as const] : []))), [threadList.data]);
  const raw = channelId ? server.data?.channelPermissions[channelId] : undefined;
  const perms = useMemo(() => (raw ? BigInt(raw) : NO_PERMS), [raw]);
  // Estable entre renders: si cambiara en cada render, todos los mensajes (memo) se repintarían.
  const context = useMemo<ChatContext>(
    () => ({
      serverId,
      roles: server.data?.roles ?? [],
      myRoleIds: server.data?.myRoleIds ?? [],
      people: members.data?.items.map((m) => m.user) ?? [],
      canMentionEveryone: hasPermission(perms, Permission.MENTION_EVERYONE),
      canAttach: hasPermission(perms, Permission.ATTACH_FILES),
      canReact: hasPermission(perms, Permission.ADD_REACTIONS),
      canCreateThreads: hasPermission(perms, Permission.CREATE_THREADS),
      openThread,
      threads,
    }),
    [serverId, server.data?.roles, server.data?.myRoleIds, members.data, perms, openThread, threads],
  );
  return { server, members, perms, context };
}
