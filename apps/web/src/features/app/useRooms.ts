import type { VoiceServerRooms } from '@ezydc/shared';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { api } from '../../lib/api';
import { qk } from '../../lib/queryClient';
import { type CallDestination, roomPath, useCallStore } from '../../stores/call';

/** Salas de todas las comunidades; se refresca mientras la pantalla está visible. */
export const useRooms = () =>
  useQuery({ queryKey: qk.rooms, queryFn: () => api<VoiceServerRooms[]>('/voice/rooms'), refetchInterval: 10_000, staleTime: 5_000, retry: 1 });

export const occupiedRooms = (data: VoiceServerRooms[] = []) =>
  data.flatMap((s) => s.rooms.filter((r) => r.occupants.length).map((room) => ({ server: s.server, room })));

/** Entra en la sala y abre su pantalla. */
export function useJoinRoom() {
  const navigate = useNavigate();
  return (d: CallDestination) => {
    useCallStore.getState().join(d);
    navigate(roomPath(d));
  };
}
