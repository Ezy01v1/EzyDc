import { Body, Controller, Get, Header, HttpCode, Param, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IdParam } from '@ezydc/shared';
import { z } from 'zod';
import { CurrentUser } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { CallsService } from './calls.service';

const id = () => new ZodPipe(IdParam);
const CallInput = z.object({ id: IdParam });
type CallInput = z.infer<typeof CallInput>;

@Controller('calls')
export class CallsController {
  constructor(private readonly calls: CallsService) {}

  @Get('current')
  @Header('Cache-Control', 'no-store')
  async current(@CurrentUser() me: string) {
    return { call: await this.calls.current(me) };
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post(':channelId')
  start(@CurrentUser() me: string, @Param('channelId', id()) channelId: string) {
    return this.calls.start(channelId, me);
  }

  @HttpCode(204)
  @Post(':channelId/accept')
  accept(@CurrentUser() me: string, @Param('channelId', id()) channelId: string, @Body(new ZodPipe(CallInput)) body: CallInput) {
    return this.calls.accept(channelId, me, body.id);
  }

  @HttpCode(204)
  @Post(':channelId/end')
  end(@CurrentUser() me: string, @Param('channelId', id()) channelId: string, @Body(new ZodPipe(CallInput)) body: CallInput) {
    return this.calls.end(channelId, me, body.id);
  }
}
