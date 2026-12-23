import { EMOJI_TYPES, type EmojiDto, MAX_EMOJI_BYTES, MAX_EMOJIS_PER_SERVER, type ServerDetail, type UploadTicket } from '@ezydc/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { api } from '../../../lib/api';
import { emojisKey } from '../../../lib/emoji';
import { putToR2 } from '../../../lib/upload';
import { Icon } from '../../../components/Icon';
import { EmptyState } from '../../../components/States';
import { confirmAction, errorText, toast } from '../../../stores/ui';
import { FieldError } from '../modals/AddServerModal';
import { SettingsHeader } from './SettingsShell';

/** Reduce a 128×128 máx. (los emojis se ven a 22–48 px). GIF se deja intacto para no perder la animación. */
async function shrink(file: File): Promise<File> {
  if (file.type === 'image/gif') return file;
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, 128 / Math.max(bmp.width, bmp.height));
  if (s === 1 && file.size <= MAX_EMOJI_BYTES) {
    bmp.close();
    return file;
  }
  const c = new OffscreenCanvas(Math.round(bmp.width * s), Math.round(bmp.height * s));
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  const blob = await c.convertToBlob({ type: 'image/webp', quality: 0.9 });
  return new File([blob], 'emoji.webp', { type: blob.type });
}

export function EmojisTab({ server }: { server: ServerDetail }) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const key = ['emojis', server.id] as const;
  const { data: emojis = [] } = useQuery({ queryKey: key, queryFn: () => api<EmojiDto[]>(`/servers/${server.id}/emojis`) });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: key });
    void qc.invalidateQueries({ queryKey: emojisKey, exact: true });
  };

  async function upload(file: File) {
    setError(null);
    if (!(EMOJI_TYPES as readonly string[]).includes(file.type) && !/^image\/(jpeg|avif)$/.test(file.type)) {
      setError('Usa PNG, GIF, WebP o JPG');
      return;
    }
    setBusy(true);
    try {
      const f = await shrink(file);
      if (f.size > MAX_EMOJI_BYTES) throw new Error('La imagen pesa más de 256 KB (en GIF, redúcelo antes)');
      if (!(EMOJI_TYPES as readonly string[]).includes(f.type)) throw new Error('Tu navegador no pudo convertir la imagen');
      const name =
        file.name
          .replace(/\.[^.]+$/, '')
          .replace(/[^a-zA-Z0-9_]/g, '_')
          .slice(0, 32)
          .padEnd(2, '_') || 'emoji';
      const t = await api<UploadTicket>(`/servers/${server.id}/emojis/upload`, { method: 'POST', body: { contentType: f.type, size: f.size } });
      await putToR2(t, f, () => {});
      await api(`/servers/${server.id}/emojis`, { method: 'POST', body: { name, uploadId: t.uploadId } });
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    } finally {
      setBusy(false);
    }
  }

  async function rename(e: EmojiDto, name: string) {
    if (name === e.name) return;
    setError(null);
    try {
      await api(`/servers/${server.id}/emojis/${e.id}`, { method: 'PATCH', body: { name } });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    }
    refresh();
  }

  async function remove(e: EmojiDto) {
    if (!(await confirmAction({ title: 'Eliminar emoji', body: `Los mensajes que usen :${e.name}: dejarán de mostrarlo.`, action: 'Eliminar' }))) return;
    try { await api(`/servers/${server.id}/emojis/${e.id}`, { method: 'DELETE' }); } catch (err) { toast(errorText(err), 'error'); }
    refresh();
  }

  const full = emojis.length >= MAX_EMOJIS_PER_SERVER;

  return (
    <div>
      <SettingsHeader title="Emojis">Úsalos escribiendo :nombre: o desde el selector.</SettingsHeader>
      <div className="card mb-4 flex flex-wrap items-center justify-between gap-3">
        <span><strong>{emojis.length} de {MAX_EMOJIS_PER_SERVER} usados</strong> <small>· PNG, GIF, WebP o JPG, máximo 256 KB</small></span>
        <button className="btn-primary" disabled={busy || full} onClick={() => input.current?.click()}><Icon name="upload" size={18} />{busy ? 'Subiendo…' : full ? 'Límite alcanzado' : 'Subir emoji'}</button>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/png,image/gif,image/webp,image/jpeg"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void upload(f);
        }}
      />
      {error && <FieldError>{error}</FieldError>}
      {emojis.length === 0 ? (
        <EmptyState icon="mood" title="Aún no hay emojis propios">Sube el primero para darle personalidad a la comunidad.</EmptyState>
      ) : (
        <ul className="emoji-grid">
          {emojis.map((e) => (
            <li key={e.id} className="card">
              <img src={e.url} alt={e.name} className="h-8 w-8 object-contain" />
              <input
                className="input"
                defaultValue={e.name}
                maxLength={32}
                aria-label={`Nombre de ${e.name}`}
                onBlur={(ev) => void rename(e, ev.target.value.trim())}
                onKeyDown={(ev) => ev.key === 'Enter' && ev.currentTarget.blur()}
              />
              <button className="icon-button text-danger" aria-label={`Eliminar ${e.name}`} title="Eliminar" onClick={() => void remove(e)}><Icon name="delete" /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
