import { Controller, Get, Header, Module, Param } from '@nestjs/common';
import { IdParam } from '@ezydc/shared';
import { CurrentUser } from '../auth/decorators';
import { ChannelsModule } from '../channels/channels.module';
import { ZodPipe } from '../common/zod.pipe';
import { OverviewService } from './overview.service';

@Controller()
class OverviewController {
  constructor(private readonly overview: OverviewService) {}

  @Get('users/me/inbox')
  @Header('Cache-Control', 'no-store')
  inbox(@CurrentUser() me: string) {
    return this.overview.inbox(me);
  }

  @Get('servers/:id/overview')
  @Header('Cache-Control', 'no-store')
  server(@CurrentUser() me: string, @Param('id', new ZodPipe(IdParam)) id: string) {
    return this.overview.server(id, me);
  }

  @Get('voice/rooms')
  @Header('Cache-Control', 'no-store')
  rooms(@CurrentUser() me: string) {
    return this.overview.rooms(me);
  }
}

@Module({ imports: [ChannelsModule], controllers: [OverviewController], providers: [OverviewService] })
export class OverviewModule {}
