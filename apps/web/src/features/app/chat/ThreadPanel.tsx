import { hasPermission, Permission, type ThreadDto } from '@ezydc/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { Avatar } from '../../../components/Avatar';
import { Icon } from '../../../components/Icon';
import { EmptyState, ErrorState, ListSkeleton } from '../../../components/States';
import { api } from '../../../lib/api';
import { displayName, formatTime, plainText, relativeTime, uuidTime } from '../../../lib/format';
import { normalize } from '../../../lib/search';
import { isUnread, mentionCount, useReadIndex } from '../../../lib/unread';
import { useAuth } from '../../../stores/auth';
import { errorText, toast } from '../../../stores/ui';
import { FieldError } from '../modals/AddServerModal';
import { useMessages } from '../messageCache';
import type { ChatContext } from './chatContext';
import ChatView from './ChatView';

type Status = 'all' | 'active' | 'archived';
const STATUSES: { id: Status; label: string }[] = [{ id: 'all', label: 'Todos' }, { id: 'active', label: 'Activos' }, { id: 'archived', label: 'Archivados' }];

export default function ThreadPanel({ parentId, parentName, messageId, initialThreadId, context, onClose }: { parentId: string; parentName: string; messageId?: string; initialThreadId?: string; context: ChatContext; onClose: () => void }) {
  const qc = useQueryClient();
  const me = useAuth((s) => s.user?.id);
  // '' = lista de hilos elegida a mano (no volver a abrir el del mensaje).
  const [selected, setSelected] = useState<string | null>(initialThreadId ?? null);
  const [busy, setBusy] = useState(false);
  const list = useQuery({ queryKey: ['threads', parentId], queryFn: () => api<ThreadDto[]>(`/channels/${parentId}/threads`) });
  const existing = messageId ? list.data?.find((t) => t.starterMessageId === messageId)?.id : undefined;
  const id = selected ?? existing;
  const detail = useQuery({ queryKey: ['thread', id], queryFn: () => api<ThreadDto>(`/threads/${id}`), enabled: !!id });
  const thread = id && !detail.error ? detail.data : undefined;
  const perms = BigInt(thread?.permissions ?? '0');
  // El mensaje original está en el canal, que ya se está viendo al lado.
  const { data: parentMessages } = useMessages(parentId);
  const starter = thread?.starterMessageId ? parentMessages?.pages.flat().find((m) => m.id === thread.starterMessageId) : undefined;

  async function archive() {
    if (!thread) return;
    setBusy(true);
    try {
      const next = await api<ThreadDto>(`/threads/${thread.id}`, { method: 'PATCH', body: { archived: !thread.archived } });
      qc.setQueryData(['thread', thread.id], next);
      await qc.invalidateQueries({ queryKey: ['threads', parentId] });
      toast(next.archived ? 'Hilo archivado' : 'Hilo reabierto');
    } catch (e) { toast(errorText(e), 'error'); } finally { setBusy(false); }
  }

  if (thread) {
    return (
      <aside aria-label={`Hilo ${thread.name ?? ''}`} className="thread-panel">
        <div className="panel-bar">
          <button className="text-button" onClick={() => setSelected('')}><Icon name="arrow_back" size={18} />Volver a todos los hilos</button>
          <button className="icon-button" aria-label="Cerrar hilo" onClick={onClose}><Icon name="close" /></button>
        </div>
        <ChatView
          key={thread.id}
          channel={thread}
          title={thread.name ?? 'Hilo'}
          subtitle={`Hilo en #${parentName}${thread.archived ? ' · Archivado' : ''}`}
          slot="thread"
          intro={starter && (
            <div className="thread-starter"><Avatar user={starter.author} size={32} /><div className="min-w-0"><p><strong>{displayName(starter.author)}</strong> <small>{formatTime(starter.createdAt)}</small></p><p className="break-words whitespace-pre-wrap">{plainText(starter)}</p></div></div>
          )}
          onBack={() => setSelected('')}
          canSend={!thread.archived && hasPermission(perms, Permission.SEND_MESSAGES_IN_THREADS)}
          canManageMessages={hasPermission(perms, Permission.MANAGE_MESSAGES)}
          context={context}
          headerActions={(thread.ownerId === me || hasPermission(perms, Permission.MANAGE_CHANNELS)) && (
            <button className="icon-button" disabled={busy} aria-label={thread.archived ? 'Reabrir hilo' : 'Archivar hilo'} title={thread.archived ? 'Reabrir' : 'Archivar'} onClick={() => void archive()}><Icon name={thread.archived ? 'unarchive' : 'archive'} /></button>
          )}
        />
      </aside>
    );
  }
  return (
    <aside aria-label="Hilos del canal" className="thread-panel">
      <div className="panel-bar"><h2>Hilos en #{parentName}</h2><button className="icon-button" aria-label="Cerrar hilos" onClick={onClose}><Icon name="close" /></button></div>
      <div className="panel-body">
        {detail.error && <ErrorState title="No se pudo abrir el hilo" error={detail.error} />}
        {id && detail.isPending ? <ListSkeleton label="Cargando hilo" /> : (
          <>
            {messageId && !existing && !list.isPending && selected === null && <NewThread parentId={parentId} messageId={messageId} onCreated={setSelected} />}
            {list.isPending ? <ListSkeleton label="Cargando hilos" />
              : list.error && !list.data ? <ErrorState title="No se pudieron cargar los hilos" error={list.error} onRetry={() => void list.refetch()} />
              : <ThreadList threads={list.data ?? []} onOpen={setSelected} />}
          </>
        )}
      </div>
    </aside>
  );
}

function NewThread({ parentId, messageId, onCreated }: { parentId: string; messageId: string; onCreated: (id: string) => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function create(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const t = await api<ThreadDto>(`/channels/${parentId}/threads`, { method: 'POST', body: { messageId, name: name.trim() } });
      qc.setQueryData(['thread', t.id], t);
      await qc.invalidateQueries({ queryKey: ['threads', parentId] });
      onCreated(t.id);
    } catch (err) { setError(errorText(err)); setBusy(false); }
  }
  return (
    <form className="card-inset mb-5" onSubmit={(e) => void create(e)}>
      <label className="field"><span>Nombre del hilo</span><input autoFocus className="input" required maxLength={100} value={name} onChange={(e) => { setName(e.target.value); setError(''); }} placeholder="Ej. Ideas para el próximo encuentro" /></label>
      {error && <FieldError>{error}</FieldError>}
      <button className="btn-primary mt-3" disabled={busy || !name.trim()}>Crear hilo desde el mensaje</button>
    </form>
  );
}

function ThreadList({ threads, onOpen }: { threads: ThreadDto[]; onOpen: (id: string) => void }) {
  const idx = useReadIndex();
  const [status, setStatus] = useState<Status>('all');
  const [search, setSearch] = useState('');
  const visible = threads.filter((t) => (status === 'all' || !!t.archived === (status === 'archived')) && normalize(t.name ?? '').includes(normalize(search)));
  if (!threads.length) return <EmptyState icon="forum" title="Aún no hay hilos">Pasa el cursor por un mensaje y elige «Abrir hilo» para seguir un tema aparte.</EmptyState>;
  return (
    <>
      <label className="search-field"><Icon name="search" size={18} /><input type="search" aria-label="Buscar hilos por nombre" placeholder="Buscar hilos…" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
      <div className="chips my-3" role="group" aria-label="Estado de los hilos">{STATUSES.map((s) => <button key={s.id} aria-pressed={status === s.id} onClick={() => setStatus(s.id)}>{s.label}</button>)}</div>
      {!visible.length && <p className="hint" role="status">No hay hilos que coincidan.</p>}
      <ul className="grid gap-2">
        {visible.map((t) => {
          const mentions = mentionCount(idx, t.id);
          return (
            <li key={t.id}><button className="card card-link w-full" onClick={() => onOpen(t.id)}>
              <Icon name={t.archived ? 'archive' : 'forum'} size={18} className={t.archived ? '' : 'text-accent'} />
              <span className="min-w-0 flex-1 text-left"><strong className="block truncate">{t.name}</strong><small>{t.archived ? 'Archivado' : t.lastMessageId ? `Activo ${relativeTime(uuidTime(t.lastMessageId))}` : 'Sin respuestas'}</small></span>
              {mentions > 0 ? <span className="tag tag-accent">Mención</span> : isUnread(idx, t.id, t.lastMessageId) && <span className="unread-dot" aria-label="Sin leer" />}
            </button></li>
          );
        })}
      </ul>
    </>
  );
}
