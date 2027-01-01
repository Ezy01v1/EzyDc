import type { InvitePreview, ServerSummary } from '@ezydc/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { api, ApiError } from '../../lib/api';
import { queryClient, qk } from '../../lib/queryClient';

export function useInvite(code: string) {
  const preview = useQuery({
    queryKey: ['invite', code],
    queryFn: () => api<InvitePreview>(`/invites/${encodeURIComponent(code)}`),
    staleTime: 60_000,
    retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status < 500),
  });
  const gone = preview.error instanceof ApiError && preview.error.status < 500 && preview.error.status !== 429;
  return { preview, gone };
}

export function useJoinInvite(code: string, replace = false) {
  const navigate = useNavigate();
  return useMutation({
    mutationFn: () => api<ServerSummary & { destinationId: string | null }>(`/invites/${encodeURIComponent(code)}`, { method: 'POST' }),
    onSuccess: async (s) => {
      await queryClient.invalidateQueries({ queryKey: qk.servers });
      void navigate(s.destinationId ? `/channels/${s.id}/${s.destinationId}?welcome=1` : `/channels/${s.id}`, { replace });
    },
  });
}
