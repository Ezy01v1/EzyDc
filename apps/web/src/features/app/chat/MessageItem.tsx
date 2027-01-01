import { useQueryClient } from '@tanstack/react-query';
import { type KeyboardEvent, memo, useMemo, useState } from 'react';
import { Avatar } from '../../../components/Avatar';
import { Menu, MenuItem } from '../../../components/Menu';
import { Modal } from '../../../components/Modal';
import { Icon } from '../../../components/Icon';
import { api } from '../../../lib/api';
import { plural } from '../../../lib/format';
import { decodeEmojis, encodeEmojis, useMyEmojis } from '../../../lib/emoji';
import { displayName, formatTime, shortTime } from '../../../lib/format';
import { renderMarkdown } from '../../../lib/markdown';
import { decodeMentions, encodeMentions, mentionsMe, roleCandidates, userCandidates } from '../../../lib/mentions';
import { hex } from '../../../lib/roles';
import { useAuth } from '../../../stores/auth';
import { useLive } from '../../../stores/live';
import { confirmAction, errorText, toast } from '../../../stores/ui';
import { type ClientMessage, patchMessage, removeMessage } from '../messageCache';
import { findAppLinks } from '../../../lib/appLink';
import { AppLinkCards } from './AppLinkCards';
import { Attachments } from './Attachments';
import { Embeds } from './Embeds';
import { useChatContext } from './chatContext';
import { QUICK_REACTIONS } from './quickReactions';
import { AddReactionButton, ReactionBar, toggleReaction } from './Reactions';

/** memo: con virtualización + memo, un mensaje nuevo solo renderiza 1 fila. */
export const MessageItem = memo(function MessageItem({
  message: m,
  grouped,
  canManage,
  targeted,
}: {
  message: ClientMessage;
  grouped: boolean;
  canManage: boolean;
  targeted?: boolean;
}) {
  const qc = useQueryClient();
  const me = useAuth((s) => s.user?.id);
  const [editing, setEditing] = useState(false);
  const [report, setReport] = useState<string | null>(null);
  const [sendingReport, setSendingReport] = useState(false);
  const ctx = useChatContext();
  const { data: emojis = [] } = useMyEmojis();
  const [draft, setDraft] = useState(m.content);
  const body = useMemo(
    () =>
      renderMarkdown(m.content, {
        user: (id) => {
          const u = m.mentions.find((x) => x.id === id) ?? ctx.people.find((x) => x.id === id);
          return u ? (u.displayName ?? u.username) : undefined;
        },
        role: (id) => {
          const r = ctx.roles.find((x) => x.id === id);
          return r ? { name: r.name, color: r.color ? hex(r.color) : undefined } : undefined;
        },
      }),
    [m.content, m.mentions, ctx.people, ctx.roles],
  );
  const links = useMemo(() => findAppLinks(m.content), [m.content]);
  const thread = ctx.threads?.get(m.id);
  const mine = m.author?.id === me;
  const highlighted = mentionsMe(m, me, ctx.myRoleIds);
  const startEdit = () => {
    setDraft(decodeEmojis(decodeMentions(m.content, [...m.mentions, ...ctx.people], ctx.roles)));
    setEditing(true);
  };

  async function saveEdit() {
    const content = encodeEmojis(
      encodeMentions(draft.trim(), [...userCandidates([...m.mentions, ...ctx.people]), ...roleCandidates(ctx.roles)]),
      emojis,
      ctx.serverId,
    );
    setEditing(false);
    if ((!content && !m.attachments.length) || content === m.content) return;
    patchMessage(qc, m.channelId, m.id, { content }); // optimista
    try {
      await api(`/channels/${m.channelId}/messages/${m.id}`, { method: 'PATCH', body: { content } });
    } catch (e) {
      patchMessage(qc, m.channelId, m.id, { content: m.content });
      toast(errorText(e, 'No se pudo editar el mensaje'), 'error');
    }
  }

  async function remove() {
    if (!(await confirmAction({ title: 'Eliminar mensaje', body: 'El mensaje desaparecerá para todas las personas. No se puede deshacer.', action: 'Eliminar' }))) return;
    try {
      await api(`/channels/${m.channelId}/messages/${m.id}`, { method: 'DELETE' });
      removeMessage(qc, m.channelId, m.id);
    } catch (e) { toast(errorText(e, 'No se pudo eliminar el mensaje'), 'error'); }
  }

  async function saveReference() {
    try {
      await api(`/users/me/saved-messages/${m.id}`, { method: 'PUT' });
      await qc.invalidateQueries({ queryKey: ['saved-messages'] });
      toast('Mensaje guardado');
    } catch (error) { toast(errorText(error), 'error'); }
  }

  async function togglePin() {
    try {
      await api(`/channels/${m.channelId}/messages/${m.id}/pin`, { method: 'PUT', body: { pinned: !m.pinned } });
      patchMessage(qc, m.channelId, m.id, { pinned: !m.pinned });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['pins', m.channelId] }),
        qc.invalidateQueries({ queryKey: ['message-context', m.channelId] }),
      ]);
      toast(m.pinned ? 'Mensaje desfijado' : 'Mensaje fijado');
    } catch (error) { toast(errorText(error), 'error'); }
  }

  async function submitReport(reason: string) {
    setSendingReport(true);
    try {
      await api(`/channels/${m.channelId}/messages/${m.id}/report`, { method: 'POST', body: { reason } });
      setReport(null);
      toast('Reporte enviado a moderación');
    } catch (error) { toast(errorText(error), 'error'); }
    finally { setSendingReport(false); }
  }

  function onEditKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void saveEdit();
    } else if (e.key === 'Escape') setEditing(false);
  }

  return (
    <article
      className="message group"
      data-grouped={grouped || undefined}
      data-highlighted={(targeted || highlighted) || undefined}
      data-pending={m.pending || undefined}
      data-new={(Date.now() - new Date(m.createdAt).getTime() < 4000) || undefined}
    >
      <div className="w-10 shrink-0">
        {grouped ? (
          <time className="invisible block pt-1 text-right text-[0.65rem] text-fg-subtle group-hover:visible">{shortTime(m.createdAt)}</time>
        ) : (
          <Avatar user={m.author} size={40} />
        )}
      </div>

      <div className="min-w-0 flex-1">
        {m.pinned && <span className="text-xs text-fg-subtle flex items-center gap-1"><Icon name="keep" size={14} />Mensaje fijado</span>}
        {m.replyTo && (
          <div className="quote">
            <strong>{displayName(m.replyTo.author)}</strong>
            <span>{m.replyTo.content || 'Archivo adjunto'}</span>
          </div>
        )}
        {!grouped && (
          <div className="flex items-baseline gap-2">
            <span className="font-semibold">{displayName(m.author)}</span>
            <time className="text-xs text-fg-subtle" dateTime={m.createdAt}>
              {formatTime(m.createdAt)}
            </time>
          </div>
        )}

        {editing ? (
          <div>
            <textarea
              autoFocus
              className="input mt-1 resize-none"
              rows={Math.min(8, draft.split('\n').length)}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onEditKey}
              maxLength={4000}
            />
            <p className="mt-1 text-xs text-fg-subtle">Esc para cancelar · Enter para guardar</p>
          </div>
        ) : (
          <div className="leading-relaxed break-words whitespace-pre-wrap text-fg/95">
            {m.content && body}
            {m.editedAt && <span className="ml-1 text-[0.65rem] text-fg-subtle">(editado)</span>}
            {m.failed && <span className="field-error"><Icon name="error" size={14} />No se pudo enviar</span>}
          </div>
        )}
        <Attachments items={m.attachments ?? []} />
        {!m.pending && <AppLinkCards links={links} />}
        <Embeds items={m.embeds ?? []} messageId={m.id} />
        {thread && (
          <button type="button" className="thread-chip" onClick={() => ctx.openThread?.(m.id)}><Icon name="forum" size={16} /><span className="truncate">{thread.name}</span>{thread.replies !== undefined && <span className="shrink-0">· {plural(thread.replies, 'respuesta', 'respuestas')}</span>}</button>
        )}
        {!m.pending && (
          <ReactionBar channelId={m.channelId} messageId={m.id} reactions={m.reactions ?? []} canReact={ctx.canReact} serverId={ctx.serverId} />
        )}
      </div>

      {!m.pending && !editing && (
        <div className="message-tools">
          {ctx.canReact && (
            <>
              {QUICK_REACTIONS.slice(0, 3).map((e) => (
                <ToolButton key={e} label={`Reaccionar ${e}`} onClick={() => void toggleReaction(qc, m.channelId, m.id, e, true)}>
                  {e}
                </ToolButton>
              ))}
              <AddReactionButton channelId={m.channelId} messageId={m.id} serverId={ctx.serverId} />
            </>
          )}
          <ToolButton label="Responder" onClick={() => useLive.getState().set({ replyTo: m })}><Icon name="reply" size={18} /></ToolButton>
          {ctx.canCreateThreads && ctx.openThread && <ToolButton label={thread ? 'Ver hilo' : 'Abrir hilo'} onClick={() => ctx.openThread?.(m.id)}><Icon name="forum" size={18} /></ToolButton>}
          {mine && (
            <ToolButton label="Editar" onClick={startEdit}>
              <Icon name="edit" size={18} />
            </ToolButton>
          )}
          <Menu label="Más acciones del mensaje">
            <MenuItem icon="keep" onClick={() => void saveReference()}>Guardar para mí</MenuItem>
            {canManage && <MenuItem icon="keep" onClick={() => void togglePin()}>{m.pinned ? 'Desfijar' : 'Fijar para el canal'}</MenuItem>}
            {ctx.serverId && !mine && <MenuItem icon="block" onClick={() => setReport('')}>Reportar mensaje</MenuItem>}
          </Menu>
          {(mine || canManage) && (
            <ToolButton label="Eliminar" onClick={() => void remove()} danger>
              <Icon name="delete" size={18} />
            </ToolButton>
          )}
        </div>
      )}
      {report !== null && <Modal title="Reportar mensaje" onClose={() => setReport(null)}
        footer={<button type="submit" form={`report-${m.id}`} className="btn-primary" disabled={sendingReport || report.trim().length < 2}>Enviar reporte</button>}>
        <form id={`report-${m.id}`} onSubmit={(e) => { e.preventDefault(); if (!sendingReport) void submitReport(report); }}>
          <label className="field"><span>Motivo del reporte</span><textarea className="input" autoFocus rows={4} minLength={2} maxLength={512} required value={report} onChange={(e) => setReport(e.target.value)} /></label>
        </form>
      </Modal>}
    </article>
  );
});

function ToolButton({
  label,
  onClick,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      title={label}
      aria-label={label}
      onClick={onClick}
      className={`tool-button ${danger ? 'text-danger' : ''}`}
    >
      {children}
    </button>
  );
}
