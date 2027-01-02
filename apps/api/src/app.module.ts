import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuthGuard } from './auth/auth.guard';
import { AuthModule } from './auth/auth.module';
import { CallsModule } from './calls/calls.module';
import { ChannelsModule } from './channels/channels.module';
import { UserThrottlerGuard } from './common/throttler.guard';
import { RedisThrottlerStorage } from './common/redis-throttler.storage';
import { CacheService } from './core/cache.service';
import { APP_CONFIG, type AppConfig } from './config/config';
import { CoreModule } from './core/core.module';
import { DmsModule } from './dms/dms.module';
import { ModerationModule } from './moderation/moderation.module';
import { MessagesModule } from './messages/messages.module';
import { NotificationsModule } from './notifications/notifications.module';
import { MetricsInterceptor } from './metrics/metrics.interceptor';
import { MetricsModule } from './metrics/metrics.module';
import { RealtimeModule } from './realtime/realtime.module';
import { RolesModule } from './roles/roles.module';
import { ServersModule } from './servers/servers.module';
import { StorageModule } from './storage/storage.module';
import { PushModule } from './push/push.module';
import { EmojisModule } from './emojis/emojis.module';
import { UsersModule } from './users/users.module';
import { ThreadsModule } from './threads/threads.module';
import { OverviewModule } from './overview/overview.module';

@Module({
  imports: [
    CoreModule,
    JwtModule.registerAsync({
      global: true,
      inject: [APP_CONFIG],
      useFactory: (cfg: AppConfig) => ({ secret: cfg.JWT_ACCESS_SECRET }),
    }),
    // Límite general: 120 req/min por usuario (o IP si anónimo). Auth tiene límites propios.
    ThrottlerModule.forRootAsync({
      inject: [CacheService],
      useFactory: (cache: CacheService) => ({
        throttlers: [{ name: 'default', ttl: 60_000, limit: 120 }],
        storage: new RedisThrottlerStorage(cache),
      }),
    }),
    AuthModule,
    UsersModule,
    ThreadsModule,
    OverviewModule,
    StorageModule,
    PushModule,
    ServersModule,
    EmojisModule,
    ChannelsModule,
    ModerationModule,
    MessagesModule,
    RolesModule,
    DmsModule,
    CallsModule,
    NotificationsModule,
    RealtimeModule,
    MetricsModule,
  ],
  providers: [
    // Orden importa: primero autenticamos (req.user) y luego limitamos por usuario.
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: UserThrottlerGuard },
    { provide: APP_INTERCEPTOR, useClass: MetricsInterceptor },
  ],
})
export class AppModule {}
