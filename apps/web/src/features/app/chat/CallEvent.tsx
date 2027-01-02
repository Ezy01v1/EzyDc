import { CALL_TEXT, type MessageDto } from '@ezydc/shared';
import { Icon } from '../../../components/Icon';
import { displayName, shortTime } from '../../../lib/format';
import { useAuth } from '../../../stores/auth';
import { useChatContext } from './chatContext';

/** Línea discreta de una llamada directa que no se contestó. */
export function CallEvent({ message: m }: { message: MessageDto }) {
  const me = useAuth((s) => s.user?.id);
  const other = useChatContext().people.find((p) => p.id !== me);
  const text = m.author?.id === me
    ? `Llamaste a ${other ? displayName(other) : 'esta persona'} · ${m.content === CALL_TEXT.busy ? 'Estaba en otra llamada' : 'No contestó'}`
    : `Llamada perdida de ${displayName(m.author)}`;
  return <p className="call-event"><Icon name="phone_missed" size={16} /><span>{text} · <time dateTime={m.createdAt}>{shortTime(m.createdAt)}</time></span></p>;
}
