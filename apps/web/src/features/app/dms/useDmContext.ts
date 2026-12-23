import type { DmChannelDto } from '@ezydc/shared';
import { useMemo } from 'react';
import { useAuth } from '../../../stores/auth';
import type { ChatContext } from '../chat/chatContext';

export function useDmContext(dm: DmChannelDto | undefined): ChatContext {
  const me = useAuth((s) => s.user);
  return useMemo<ChatContext>(
    () => ({
      serverId: null,
      roles: [],
      myRoleIds: [],
      people: [...(dm?.recipients ?? []), ...(me ? [me] : [])],
      canMentionEveryone: false,
      canAttach: true,
      canReact: true,
    }),
    [dm?.recipients, me],
  );
}
