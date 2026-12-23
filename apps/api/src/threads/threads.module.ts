import { Body, Controller, Get, Module, Param, Patch, Post } from '@nestjs/common';
import { CreateThreadInput, IdParam, UpdateThreadInput } from '@ezydc/shared';
import { CurrentUser } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { ThreadsService } from './threads.service';
const id = () => new ZodPipe(IdParam);
@Controller()
class ThreadsController {
  constructor(private readonly threads: ThreadsService) {}
  @Get('channels/:id/threads') list(@CurrentUser() me: string, @Param('id', id()) parentId: string) { return this.threads.list(parentId, me); }
  @Post('channels/:id/threads') create(@CurrentUser() me: string, @Param('id', id()) parentId: string, @Body(new ZodPipe(CreateThreadInput)) body: CreateThreadInput) { return this.threads.create(parentId, me, body); }
  @Get('threads/:id') get(@CurrentUser() me: string, @Param('id', id()) threadId: string) { return this.threads.get(threadId, me); }
  @Patch('threads/:id') archive(@CurrentUser() me: string, @Param('id', id()) threadId: string, @Body(new ZodPipe(UpdateThreadInput)) body: UpdateThreadInput) { return this.threads.archive(threadId, me, body.archived); }
}
@Module({ controllers: [ThreadsController], providers: [ThreadsService] })
export class ThreadsModule {}
