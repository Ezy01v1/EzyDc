import { PresenceService } from '../core/presence.service';
import { Injectable, NotFoundException } from '@nestjs/common';
import type { ProfileImageKind, ProfileImageUploadInput, UpdateProfileInput, UserPublic, UserSelf } from '@ezydc/shared';
import type { ServerSummary } from '@ezydc/shared';
import { StorageService } from '../storage/storage.service';
import { UploadsService } from '../storage/uploads.service';
import { toUserSelf, userPublicSelect } from '../common/mappers';
import { PrismaService } from '../core/prisma.service';
import { RealtimeService, room } from '../core/realtime.service';


@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService, private readonly realtime: RealtimeService, private readonly presence: PresenceService,
    private readonly storage: StorageService, private readonly uploads: UploadsService) {}

  async getSelf(userId: string): Promise<UserSelf> {
    const u = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!u) throw new NotFoundException();
    return toUserSelf(u);
  }

  async getPublic(userId: string): Promise<UserPublic & { bio: string | null; customStatus: string | null; bannerUrl: string | null }> {
    const u = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { ...userPublicSelect, bio: true, customStatus: true, bannerUrl: true },
    });
    if (!u) throw new NotFoundException('Usuario no encontrado');
    return u;
  }

  /** Solo comunidades de las que YO también formo parte. */
  mutualServers(me: string, userId: string): Promise<ServerSummary[]> {
    return this.prisma.server.findMany({
      where: { AND: [{ members: { some: { userId: me } } }, { members: { some: { userId } } }] },
      select: { id: true, name: true, iconUrl: true, ownerId: true },
      orderBy: { name: 'asc' },
      take: 50,
    });
  }

  requestImageUpload(userId: string, kind: ProfileImageKind, input: ProfileImageUploadInput) {
    return this.uploads.issue(userId, `profile:${kind}`, (id) => `profiles/${userId}/${kind}/${id}`, {
      filename: kind, contentType: input.contentType, size: input.size,
    });
  }

  async setImage(userId: string, kind: ProfileImageKind, uploadId: string): Promise<UserSelf> {
    const pending = await this.uploads.consume(userId, `profile:${kind}`, uploadId);
    const user = await this.prisma.user.update({ where: { id: userId }, data: { [kind === 'avatar' ? 'avatarUrl' : 'bannerUrl']: this.storage.publicUrl(pending.key) } });
    // Las versiones anteriores quedan para la limpieza diferida de objetos sin referencias.
    return toUserSelf(user);
  }

  async removeImage(userId: string, kind: ProfileImageKind): Promise<UserSelf> {
    const user = await this.prisma.user.update({ where: { id: userId }, data: { [kind === 'avatar' ? 'avatarUrl' : 'bannerUrl']: null } });
    return toUserSelf(user);
  }

  async updateProfile(userId: string, input: UpdateProfileInput): Promise<UserSelf> {
    const u = await this.prisma.user.update({ where: { id: userId }, data: input });
    if (input.status !== undefined) {
      const memberships = await this.prisma.member.findMany({ where: { userId }, select: { serverId: true } });
      const online = (await this.presence.update(userId)) > 0;
      this.realtime.emit(memberships.map((m) => room.server(m.serverId)), 'PRESENCE_UPDATE', {
        userId, status: online && u.status !== 'INVISIBLE' ? u.status : 'OFFLINE',
      });
    }
    return toUserSelf(u);
  }
}
