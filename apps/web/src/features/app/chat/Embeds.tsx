import type { EmbedDto } from '@ezydc/shared';
import { apiUrl } from '../../../lib/api';
import { parseAppLink } from '../../../lib/appLink';

/** Tarjetas de vista previa de enlaces (generadas en el servidor; aquí solo se pintan). */
export function Embeds({ items, messageId }: { items: EmbedDto[]; messageId: string }) {
  if (items.every((e) => parseAppLink(e.url))) return null; // los de la app llevan su propia tarjeta
  return (
    <div className="mt-1 flex flex-col items-start gap-1.5">
      {items.map((e, index) =>
        parseAppLink(e.url) ? null : !e.title && !e.description && e.image ? (
          // Enlace directo a una imagen: solo la imagen.
          <a key={e.url} href={e.url} target="_blank" rel="noopener noreferrer nofollow" className="block overflow-hidden rounded-md">
            <img src={apiUrl(`/previews/images/${messageId}/${index}`)} crossOrigin="use-credentials" alt="" loading="lazy" referrerPolicy="no-referrer" className="max-h-[300px] max-w-[min(400px,100%)] object-contain" />
          </a>
        ) : (
          <article
            key={e.url}
            className="embed-card"
            style={{ borderLeftColor: e.color ?? 'var(--line)' }}
          >
            {e.siteName && <div className="truncate text-xs text-fg-subtle">{e.siteName}</div>}
            {e.title && (
              <a href={e.url} target="_blank" rel="noopener noreferrer nofollow" className="line-clamp-2 font-semibold text-accent hover:underline">
                {e.title}
              </a>
            )}
            {e.description && <p className="line-clamp-3 text-sm text-fg-muted">{e.description}</p>}
            {e.image && (
              <img
                src={apiUrl(`/previews/images/${messageId}/${index}`)}
                crossOrigin="use-credentials"
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
                className="mt-1 max-h-[220px] w-full rounded object-cover"
                onError={(ev) => (ev.currentTarget.style.display = 'none')}
              />
            )}
          </article>
        ),
      )}
    </div>
  );
}
