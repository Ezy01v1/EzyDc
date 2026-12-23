import { Body, Controller, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IdParam } from '@ezydc/shared';
import { z } from 'zod';
import { CurrentUser } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { RelationshipsService } from './relationships.service';
const RequestInput = z.object({ username: z.string().trim().min(1).max(32) });
const ActionInput = z.object({ action: z.enum(['request', 'accept', 'block', 'remove']) });
@Controller('users/me/relationships')
export class RelationshipsController {
  constructor(private readonly relationships: RelationshipsService) {}
  @Get() list(@CurrentUser() me: string) { return this.relationships.list(me); }
  @Post() @HttpCode(204) @Throttle({ default: { limit: 10, ttl: 60_000 } })
  request(@CurrentUser() me: string, @Body(new ZodPipe(RequestInput)) body: z.infer<typeof RequestInput>) { return this.relationships.request(me, body.username); }
  @Put(':id') @HttpCode(204)
  change(@CurrentUser() me: string, @Param('id', new ZodPipe(IdParam)) id: string, @Body(new ZodPipe(ActionInput)) body: z.infer<typeof ActionInput>) { return this.relationships.change(me, id, body.action); }
}
