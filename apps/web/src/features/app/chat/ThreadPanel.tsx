import { hasPermission, Permission, type ThreadDto } from '@ezydc/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../../lib/api';
import { useAuth } from '../../../stores/auth';
import ChatView from './ChatView';
import type { ChatContext } from './chatContext';
import { isUnread, mentionCount, useReadIndex } from '../../../lib/unread';
export default function ThreadPanel({ parentId, messageId, initialThreadId, context, onClose }: { parentId: string; messageId?: string; initialThreadId?: string; context: ChatContext; onClose: () => void }) {
  const qc = useQueryClient(); const me = useAuth((s) => s.user?.id);
  const readIndex = useReadIndex();
  const [filter, setFilter] = useState<'all' | 'active' | 'archived'>('all');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string | null>(initialThreadId ?? null); const [name, setName] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const { data: threads = [], error: loadError, isPending } = useQuery({ queryKey: ['threads', parentId], queryFn: () => api<ThreadDto[]>(`/channels/${parentId}/threads`) });
  const existing = messageId ? threads.find((t) => t.starterMessageId === messageId)?.id : null;
  const term = search.trim().toLocaleLowerCase();
  const visibleThreads = threads.filter((thread) => {
    const matchesStatus = filter === 'all' || thread.archived === (filter === 'archived');
    return matchesStatus && (thread.name ?? '').toLocaleLowerCase().includes(term);
  });
  const id = selected ?? existing;
  const detail = useQuery({ queryKey: ['thread', id], queryFn: () => api<ThreadDto>(`/threads/${id}`), enabled: !!id });
  const thread = detail.error ? undefined : detail.data;
  const perms = BigInt(thread?.permissions ?? '0');
  async function create() {
    setBusy(true); setError('');
    try {
      const result = await api<ThreadDto>(`/channels/${parentId}/threads`, { method: 'POST', body: { messageId, name } });
      qc.setQueryData(['thread', result.id], result); setSelected(result.id); await qc.invalidateQueries({ queryKey: ['threads', parentId] });
    } catch (e) { setError(e instanceof Error ? e.message : 'Error'); } finally { setBusy(false); }
  }
  async function archive() {
    if (!thread) return; setBusy(true); setError('');
    try { const next = await api<ThreadDto>(`/threads/${thread.id}`, { method: 'PATCH', body: { archived: !thread.archived } }); qc.setQueryData(['thread', thread.id], next); await qc.invalidateQueries({ queryKey: ['threads', parentId] }); }
    catch (e) { setError(e instanceof Error ? e.message : 'Error'); } finally { setBusy(false); }
  }
  return <aside aria-label="Hilos del canal" className="thread-panel">
    <header className="flex h-12 shrink-0 items-center justify-between border-b border-surface-0 px-3"><button className="btn-ghost" onClick={() => setSelected('')}>Hilos</button><button className="btn-ghost" aria-label="Cerrar hilos" onClick={onClose}>✕</button></header>
    {(error || loadError || detail.error) && <p role="alert" className="p-3 text-danger">{error || loadError?.message || detail.error?.message}</p>}
    {thread ? <>
      <div className="flex items-center justify-between p-2 text-sm"><button className="btn-ghost" onClick={() => setSelected('')}>Ver todos</button>{thread.archived && <span>Archivado</span>}{(thread.ownerId === me || hasPermission(perms, Permission.MANAGE_CHANNELS)) && <button className="btn-ghost" disabled={busy} onClick={() => void archive()}>{thread.archived ? 'Reabrir' : 'Archivar'}</button>}</div>
      <ChatView key={thread.id} channel={thread} title={thread.name ?? 'Hilo'} icon="🧵" slot="thread" canSend={!thread.archived && hasPermission(perms, Permission.SEND_MESSAGES_IN_THREADS)} canManageMessages={hasPermission(perms, Permission.MANAGE_MESSAGES)} context={{ ...context, canCreateThreads: false, openThread: undefined }} />
    </> : <div className="overflow-y-auto p-4">
      {isPending && <p>Cargando…</p>}
      {messageId && !existing && !isPending && <form className="mb-6 space-y-2" onSubmit={(e) => { e.preventDefault(); void create(); }}><label className="block">Nombre del hilo<input className="input mt-2" required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} /></label><button className="btn-primary" disabled={busy}>Crear hilo desde el mensaje</button></form>}
      {threads.length > 0 && <div className="mb-4 space-y-2">
        <input type="search" aria-label="Buscar hilos por nombre" placeholder="Buscar hilos…" className="input" value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="flex flex-wrap gap-1" role="group" aria-label="Estado de los hilos">
          <button className="btn-ghost aria-pressed:bg-surface-3" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>Todos</button>
          <button className="btn-ghost aria-pressed:bg-surface-3" aria-pressed={filter === 'active'} onClick={() => setFilter('active')}>Activos</button>
          <button className="btn-ghost aria-pressed:bg-surface-3" aria-pressed={filter === 'archived'} onClick={() => setFilter('archived')}>Archivados</button>
        </div>
      </div>}
      <ul className="space-y-2">{visibleThreads.map((t) => <li key={t.id}><button onClick={() => setSelected(t.id)} className="w-full rounded bg-surface-1 px-3 py-2 text-left hover:bg-surface-3">{isUnread(readIndex, t.id, t.lastMessageId) ? '• ' : ''}🧵 {t.name}{t.archived ? ' · Archivado' : ''}{mentionCount(readIndex, t.id) > 0 ? ` · ${mentionCount(readIndex, t.id)} menciones` : ''}</button></li>)}</ul>
      {!isPending && !loadError && visibleThreads.length === 0 && <p className="mt-3 text-fg-muted" role="status">{threads.length ? 'No hay hilos que coincidan.' : 'Aún no hay hilos. Abre uno desde un mensaje.'}</p>}
    </div>}
  </aside>;
}
