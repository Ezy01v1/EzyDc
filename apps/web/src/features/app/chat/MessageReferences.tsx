import type { MessageReference } from '@ezydc/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { api } from '../../../lib/api';
import { plainText } from '../../../lib/format';
import { messageLink } from '../../../lib/messageLink';
import { errorText, toast } from '../../../stores/ui';

export function MessageReferences({ channelId, onOpen }: { channelId?: string; onOpen?: () => void }) {
  const qc = useQueryClient();
  const path = channelId ? `/channels/${channelId}/pins` : '/users/me/saved-messages';
  const key = channelId ? ['pins', channelId] : ['saved-messages'];
  const list = useQuery({ queryKey: key, queryFn: () => api<MessageReference[]>(path) });

  async function remove(id: string) {
    try {
      await api(`/users/me/saved-messages/${id}`, { method: 'DELETE' });
      await qc.invalidateQueries({ queryKey: key });
    } catch (error) { toast(errorText(error), 'error'); }
  }

  if (list.isPending) return <p className="hint p-3">Cargando mensajes…</p>;
  if (list.isError) return <p className="field-error p-3" role="alert">{errorText(list.error)}</p>;
  if (!list.data.length) return <p className="hint p-3">{channelId ? 'Aún no hay mensajes fijados.' : 'Aún no has guardado mensajes.'}</p>;
  return <ul className="rows">
    {list.data.map((message) => <li key={message.id} className="person-row">
      <Link className="min-w-0 flex-1 truncate" onClick={onOpen} to={messageLink(message.serverId, message.channelId, message.id, message.parentId)}>{plainText({ content: message.text, mentions: [] }) || 'Mensaje con adjunto'}</Link>
      {!channelId && <button type="button" className="btn-secondary btn-sm" onClick={() => void remove(message.id)}>Quitar</button>}
    </li>)}
  </ul>;
}
