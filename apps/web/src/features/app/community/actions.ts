import type { ServerSummary } from '@ezydc/shared';
import type { QueryClient } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import { qk } from '../../../lib/queryClient';
import { confirmAction, errorText, toast } from '../../../stores/ui';

/** Devuelve true si se llegó a salir o eliminar. */
export async function leaveServer(qc: QueryClient, server: ServerSummary, isOwner: boolean): Promise<boolean> {
  const ok = await confirmAction(
    isOwner
      ? { title: 'Eliminar comunidad', body: `Se eliminará «${server.name}» con todos sus canales y mensajes. No se puede deshacer.`, action: 'Eliminar' }
      : { title: 'Salir de la comunidad', body: `Dejarás de ver «${server.name}». Necesitarás otra invitación para volver.`, action: 'Salir' },
  );
  if (!ok) return false;
  try {
    await api(isOwner ? `/servers/${server.id}` : `/servers/${server.id}/members/@me`, { method: 'DELETE' });
    await qc.invalidateQueries({ queryKey: qk.servers });
    void qc.invalidateQueries({ queryKey: qk.inbox });
    toast(isOwner ? 'Comunidad eliminada' : `Has salido de ${server.name}`);
    return true;
  } catch (e) {
    toast(errorText(e), 'error');
    return false;
  }
}
