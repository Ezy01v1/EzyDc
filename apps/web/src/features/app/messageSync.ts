import type { MessageDto } from '@ezydc/shared';
import type { InfiniteData, QueryClient } from '@tanstack/react-query';

type Pages = InfiniteData<(MessageDto & { pending?: boolean })[], string | undefined>;

/**
 * Los mensajes completos solo llegan al chat que está en pantalla. Para el resto solo llega un aviso:
 * si ese chat estaba guardado se descarta, y al abrirlo se vuelve a pedir ya con el mensaje nuevo.
 */
export async function syncActivity(
  qc: QueryClient,
  channelId: string,
  messageId: string,
  visible: boolean,
  fetchAfter: (after: string) => Promise<MessageDto[]>,
): Promise<void> {
  const queryKey = ['messages', channelId];
  const has = (d: Pages | undefined, id: string) => !!d?.pages.some((p) => p.some((m) => m.id === id));
  const data = qc.getQueryData<Pages>(queryKey);
  if (has(data, messageId)) return;
  if (!visible) return qc.removeQueries({ queryKey });
  if (!data) return;
  // Visible, pero el mensaje llegó antes de terminar de suscribirse: se pide solo lo que falta.
  const after = data.pages[0]?.filter((m) => !m.pending).at(-1)?.id;
  if (!after) return qc.invalidateQueries({ queryKey });
  const missed = await fetchAfter(after);
  qc.setQueryData<Pages>(queryKey, (d) => {
    if (!d) return d;
    const fresh = missed.filter((m) => !has(d, m.id));
    return fresh.length ? { ...d, pages: [[...(d.pages[0] ?? []), ...fresh], ...d.pages.slice(1)] } : d;
  });
}
