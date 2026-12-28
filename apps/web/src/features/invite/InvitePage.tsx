import type { InvitePreview, ServerSummary } from '@ezydc/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router';
import { SpaceIcon } from '../../components/Avatar';
import { Icon } from '../../components/Icon';
import { api, ApiError } from '../../lib/api';
import { plural } from '../../lib/format';
import { AuthLayout, FormError } from '../auth/AuthCard';
import { queryClient, qk } from '../../lib/queryClient';

export default function InvitePage() {
  const { code = '' } = useParams();
  const navigate = useNavigate();
  const preview = useQuery({
    queryKey: ['invite', code],
    queryFn: () => api<InvitePreview>(`/invites/${encodeURIComponent(code)}`),
  });
  const join = useMutation({
    mutationFn: () => api<ServerSummary & { destinationId: string | null }>(`/invites/${encodeURIComponent(code)}`, { method: 'POST' }),
    onSuccess: async (s) => {
      await queryClient.invalidateQueries({ queryKey: qk.servers });
      navigate(s.destinationId ? `/channels/${s.id}/${s.destinationId}?welcome=1` : `/channels/${s.id}`, { replace: true });
    },
  });

  const gone = preview.error instanceof ApiError && preview.error.status < 500;
  return (
    <AuthLayout>
      <section className="card auth-card invite-card">
        {preview.isPending && <><span className="skeleton h-16 w-16" /><span className="skeleton h-6 w-40" /><p role="status" className="sr-only">Cargando invitación</p></>}
        {preview.isError && (
          <>
            <span className="empty-icon empty-icon-danger"><Icon name="error" size={26} /></span>
            <h1>{gone ? 'Esta invitación ha caducado' : 'No se pudo abrir la invitación'}</h1>
            <p className="hint">{gone ? 'El enlace ya no es válido o alcanzó su límite de usos. Pide uno nuevo.' : 'Comprueba tu conexión e inténtalo de nuevo.'}</p>
            {gone ? <Link to="/channels/@me" className="btn-secondary btn-lg"><Icon name="home" size={18} />Ir al inicio</Link> : <button className="btn-primary btn-lg" onClick={() => void preview.refetch()}>Reintentar</button>}
          </>
        )}
        {preview.data && (
          <>
            <SpaceIcon name={preview.data.server.name} iconUrl={preview.data.server.iconUrl} size={64} />
            <span className="tag">Invitación a comunidad</span>
            <h1>{preview.data.server.name}</h1>
            <p className="hint flex items-center gap-2"><Icon name="group" size={18} />{plural(preview.data.server.memberCount, 'miembro', 'miembros')}</p>
            {join.isError && <FormError>{join.error.message}</FormError>}
            <button className="btn-primary btn-lg" disabled={join.isPending} onClick={() => join.mutate()}>{join.isPending ? 'Uniéndote…' : 'Unirme a la comunidad'}</button>
            <Link to="/channels/@me" className="btn-secondary btn-lg">Ahora no</Link>
          </>
        )}
      </section>
    </AuthLayout>
  );
}
