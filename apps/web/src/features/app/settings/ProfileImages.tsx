import { MAX_PROFILE_IMAGE_BYTES, type ProfileImageKind, type UploadTicket, type UserSelf } from '@ezydc/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Avatar } from '../../../components/Avatar';
import { api } from '../../../lib/api';
import { putToR2 } from '../../../lib/upload';
import { useAuth } from '../../../stores/auth';

async function prepareImage(file: File, kind: ProfileImageKind): Promise<File> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('Elige una imagen PNG, JPG o WebP.');
  if (file.size > 10 * 1024 * 1024) throw new Error('La imagen original debe pesar como máximo 10 MB.');
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('No pudimos leer esta imagen.'); });
  try {
    const width = kind === 'avatar' ? 512 : 1600;
    const height = kind === 'avatar' ? 512 : 600;
    const ratio = width / height;
    const sourceWidth = Math.min(bitmap.width, bitmap.height * ratio);
    const sourceHeight = sourceWidth / ratio;
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No pudimos preparar la imagen.');
    context.drawImage(bitmap, (bitmap.width - sourceWidth) / 2, (bitmap.height - sourceHeight) / 2, sourceWidth, sourceHeight, 0, 0, width, height);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => b ? resolve(b) : reject(new Error('No pudimos preparar la imagen.')), 'image/webp', 0.85));
    if (blob.size > MAX_PROFILE_IMAGE_BYTES || !['image/png', 'image/webp'].includes(blob.type)) throw new Error('La imagen preparada supera el límite de 2 MB.');
    return new File([blob], `${kind}.${blob.type === 'image/png' ? 'png' : 'webp'}`, { type: blob.type });
  } finally { bitmap.close(); }
}

export function ProfileImages() {
  const user = useAuth((s) => s.user)!;
  const qc = useQueryClient();
  const avatarInput = useRef<HTMLInputElement>(null);
  const bannerInput = useRef<HTMLInputElement>(null);
  const [selection, setSelection] = useState<{ kind: ProfileImageKind; file: File; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => () => { if (selection) URL.revokeObjectURL(selection.url); }, [selection]);
  // Solo se previsualizan imágenes locales hasta pulsar Aplicar.
  async function choose(file: File | undefined, kind: ProfileImageKind) {
    if (!file) return;
    setMessage(null); setBusy(true);
    try {
      const prepared = await prepareImage(file, kind);
      if (selection) URL.revokeObjectURL(selection.url);
      setSelection({ kind, file: prepared, url: URL.createObjectURL(prepared) });
    } catch (error) { setMessage(error instanceof Error ? error.message : 'No pudimos preparar la imagen.'); }
    finally { setBusy(false); }
  }
  function cancel() { if (selection) URL.revokeObjectURL(selection.url); setSelection(null); }
  async function save(kind: ProfileImageKind, remove = false) {
    setBusy(true); setMessage(null); setProgress(0);
    try {
      if (!remove) {
        if (!selection || selection.kind !== kind) return;
        const ticket = await api<UploadTicket>(`/users/me/images/${kind}/uploads`, { method: 'POST', body: { contentType: selection.file.type, size: selection.file.size } });
        await putToR2(ticket, selection.file, setProgress);
        useAuth.getState().setUser(await api<UserSelf>(`/users/me/images/${kind}`, { method: 'PUT', body: { uploadId: ticket.uploadId } }));
        cancel();
      } else {
        useAuth.getState().setUser(await api<UserSelf>(`/users/me/images/${kind}`, { method: 'DELETE' }));
      }
      void qc.invalidateQueries();
      setMessage(remove ? 'Imagen quitada.' : 'Imagen guardada.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'No pudimos guardar la imagen.'); }
    finally { setBusy(false); }
  }
  const avatarUrl = selection?.kind === 'avatar' ? selection.url : user.avatarUrl;
  const bannerUrl = selection?.kind === 'banner' ? selection.url : user.bannerUrl;
  return <section className="profile-images" aria-label="Imágenes del perfil">
    <div className="profile-image-preview">{bannerUrl && <img className="profile-image-cover" src={bannerUrl} alt="Banner del perfil" />}<div className="profile-image-identity"><Avatar user={{ ...user, avatarUrl }} size={72} /><strong>{user.displayName ?? user.username}</strong></div></div>
    <p className="hint mt-3">PNG, JPG o WebP, hasta 10 MB. Recorte centrado: avatar cuadrado y banner panorámico. Revisa el resultado antes de aplicar.</p>
    <div className="profile-image-actions">
      <button type="button" className="btn-secondary btn-sm" disabled={busy || !!selection} onClick={() => avatarInput.current?.click()}>Cambiar avatar</button>
      <button type="button" className="btn-secondary btn-sm" disabled={busy || !!selection} onClick={() => bannerInput.current?.click()}>Cambiar banner</button>
      {user.avatarUrl && <button type="button" className="btn-secondary btn-sm" disabled={busy || !!selection} onClick={() => void save('avatar', true)}>Quitar avatar</button>}
      {user.bannerUrl && <button type="button" className="btn-secondary btn-sm" disabled={busy || !!selection} onClick={() => void save('banner', true)}>Quitar banner</button>}
    </div>
    <input ref={avatarInput} type="file" accept="image/png,image/jpeg,image/webp" aria-label="Elegir avatar" hidden onChange={(e) => { void choose(e.target.files?.[0], 'avatar'); e.target.value = ''; }} />
    <input ref={bannerInput} type="file" accept="image/png,image/jpeg,image/webp" aria-label="Elegir banner" hidden onChange={(e) => { void choose(e.target.files?.[0], 'banner'); e.target.value = ''; }} />
    {selection && <div className="profile-image-actions"><button type="button" className="btn-primary btn-sm" disabled={busy} onClick={() => void save(selection.kind)}>Aplicar {selection.kind === 'avatar' ? 'avatar' : 'banner'}</button><button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={cancel}>Cancelar</button></div>}
    <p className="text-sm text-fg-muted" role="status">{busy ? `Preparando o guardando imagen… ${progress > 0 ? `${progress} %` : ''}` : message}</p>
  </section>;
}
