/** Enlace a la propia app: se abre dentro, sin pestaña ni navegador nuevos. */
export type AppLink =
  | { kind: 'invite'; path: string; code: string }
  | { kind: 'channel'; path: string; serverId: string; channelId: string | null };

const ID = '[0-9a-f-]{36}';
const INVITE = /^\/invite\/([\w-]{1,64})\/?$/;
const CHANNEL = new RegExp(`^/channels/(@me|${ID})(?:/(${ID}))?/?$`);

export function parseAppLink(url: string, origin = window.location.origin): AppLink | null {
  if (!URL.canParse(url)) return null;
  const u = new URL(url);
  if (u.origin !== origin || u.username || u.password) return null;
  const path = u.pathname + u.search;
  const invite = INVITE.exec(u.pathname);
  if (invite) return { kind: 'invite', path, code: invite[1]! };
  const channel = CHANNEL.exec(u.pathname);
  return channel ? { kind: 'channel', path, serverId: channel[1]!, channelId: channel[2] ?? null } : null;
}

/** Enlaces de la app en un mensaje, sin repetir. */
export function findAppLinks(text: string, origin?: string): AppLink[] {
  const found = new Map<string, AppLink>();
  for (const url of text.match(/https?:\/\/[^\s<>]+[^\s<>.,:;"')\]!?]/g) ?? []) {
    const link = parseAppLink(url, origin);
    if (link) found.set(link.path, link);
  }
  return [...found.values()];
}
