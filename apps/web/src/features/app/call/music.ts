import type { MusicActionInput, MusicState } from '@ezydc/shared';
import { type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import { errorText, toast } from '../../../stores/ui';

/** `startedAt`: instante local en que habría empezado; la posición sale de restar. */
export type LocalMusic = MusicState & { startedAt: number };
const key = (channelId: string) => ['music', channelId] as const;
const localize = (s: MusicState): LocalMusic => ({ ...s, startedAt: Date.now() - s.positionMs });

export const receiveMusic = (qc: QueryClient, s: MusicState) => qc.setQueryData(key(s.channelId), localize(s));
export const musicPosition = (m: LocalMusic) => (m.playing ? Date.now() - m.startedAt : m.positionMs);

export function useMusic(channelId: string) {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: key(channelId), queryFn: async () => localize(await api<MusicState>(`/voice/${channelId}/music`)), staleTime: 60_000 });
  async function act(body: MusicActionInput, quiet = false): Promise<boolean> {
    try {
      receiveMusic(qc, await api<MusicState>(`/voice/${channelId}/music`, { method: 'POST', body }));
      return true;
    } catch (e) {
      if (!quiet) toast(errorText(e), 'error');
      return false;
    }
  }
  return { music: data, act };
}
