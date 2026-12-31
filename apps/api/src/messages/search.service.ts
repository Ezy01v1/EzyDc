import { Injectable } from '@nestjs/common';
import { hasPermission, type MessageSearchResult, type Page, Permission, type SearchMessagesQuery } from '@ezydc/shared';
import { Prisma } from '@prisma/client';
import { userPublicSelect } from '../common/mappers';
import { PermissionsService } from '../core/permissions.service';
import { PrismaService } from '../core/prisma.service';
import { previewText } from '../overview/overview.service';

/** "¡Reunión mañana!" → "reunion:* & manana:*". Vacío si no queda ninguna palabra. */
export function toSearchQuery(q: string): string {
  const words = q.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').match(/[\p{L}\p{N}]+/gu) ?? [];
  return words.slice(0, 8).map((w) => `${w}:*`).join(' & ');
}

@Injectable()
export class SearchService {
  constructor(private readonly prisma: PrismaService, private readonly perms: PermissionsService) {}

  /** Solo en lo que la persona puede leer ahora mismo. */
  async messages(userId: string, input: SearchMessagesQuery): Promise<Page<MessageSearchResult>> {
    const query = toSearchQuery(input.q);
    if (!query) return { items: [], next: null };
    const candidates = await this.prisma.channel.findMany({
      where: { id: input.channelId, lastMessageId: { not: null }, OR: [{ participants: { some: { userId } } }, { type: { in: ['TEXT', 'ANNOUNCEMENT', 'VOICE', 'THREAD'] }, server: { members: { some: { userId } } } }] },
      select: { id: true },
    });
    const allowed = await Promise.all(candidates.map(async (c) => {
      const p = await this.perms.channelPermissions(c.id, userId).catch(() => null); // hilo huérfano
      return !!p && hasPermission(p.perms, Permission.VIEW_CHANNEL, Permission.READ_MESSAGE_HISTORY);
    }));
    const ids = candidates.filter((_, i) => allowed[i]).map((c) => c.id);
    if (!ids.length) return { items: [], next: null };

    // La expresión es la misma que la del índice messages_content_search_idx.
    const hits = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM messages
      WHERE to_tsvector('simple'::regconfig, translate(lower(content), 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunaeiouun')) @@ to_tsquery('simple'::regconfig, ${query})
        AND channel_id = ANY(${ids}::uuid[])
        ${input.authorId ? Prisma.sql`AND author_id = ${input.authorId}::uuid` : Prisma.empty}
        ${input.fromDate ? Prisma.sql`AND created_at >= ${new Date(input.fromDate)}` : Prisma.empty}
        ${input.toDate ? Prisma.sql`AND created_at < ${new Date(input.toDate)} + interval '1 day'` : Prisma.empty}
        ${input.before ? Prisma.sql`AND id < ${input.before}::uuid` : Prisma.empty}
      ORDER BY id DESC LIMIT ${input.limit}`;
    const rows = await this.prisma.message.findMany({
      where: { id: { in: hits.map((h) => h.id) } },
      orderBy: { id: 'desc' },
      select: {
        id: true, content: true, createdAt: true, channelId: true,
        author: { select: userPublicSelect },
        userMentions: { select: { user: { select: userPublicSelect } } },
        _count: { select: { attachments: true } },
        channel: { select: { type: true, name: true, serverId: true, parentId: true, server: { select: { name: true } }, participants: { where: { userId: { not: userId } }, select: { user: { select: userPublicSelect } } } } },
      },
    });
    return {
      items: rows.map((m) => ({
        message: { id: m.id, author: m.author, text: previewText(m.content, new Map(m.userMentions.map(({ user: u }) => [u.id, u.displayName ?? u.username]))), attachments: m._count.attachments, createdAt: m.createdAt.toISOString() },
        channelId: m.channelId, channelType: m.channel.type,
        channelName: m.channel.name ?? (m.channel.participants.map(({ user: u }) => u.displayName ?? u.username).join(', ') || null),
        serverId: m.channel.serverId, serverName: m.channel.server?.name ?? null,
        parentId: m.channel.type === 'THREAD' ? m.channel.parentId : null,
      })),
      next: hits.length === input.limit ? hits[hits.length - 1]!.id : null,
    };
  }
}
