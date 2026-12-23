import type { ServerDetail, VoiceOccupant } from '@ezydc/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../../lib/api';

export const useOccupants = (server: ServerDetail) =>
  useQuery({
    queryKey: ['voice-occupants', server.id],
    queryFn: () => api<Record<string, VoiceOccupant[]>>(`/voice/servers/${server.id}/occupants`),
    enabled: server.channels.some((c) => c.type === 'VOICE'),
    refetchInterval: 10_000,
    retry: false,
  }).data;
