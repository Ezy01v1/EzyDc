/** Ruta interna a un mensaje, también dentro de un hilo. */
export function messageLink(serverId: string | null, channelId: string, messageId: string, parentId?: string | null): string {
  const params = new URLSearchParams({ at: messageId });
  if (parentId) params.set('thread', channelId);
  return `/channels/${serverId ?? '@me'}/${parentId ?? channelId}?${params}`;
}
