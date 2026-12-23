import { Controller, Get, Query } from '@nestjs/common';
import { MessageQuery } from '@ezydc/shared';
import { CurrentUser } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { MessagesService } from './messages.service';
@Controller('users/me/mentions')
export class MentionsController {
  constructor(private readonly messages: MessagesService) {}
  @Get() list(@CurrentUser() me: string, @Query(new ZodPipe(MessageQuery)) q: MessageQuery) { return this.messages.recentMentions(me, q); }
}
