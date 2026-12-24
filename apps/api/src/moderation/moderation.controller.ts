import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put } from '@nestjs/common';
import { IdParam, ModerationInput, TimeoutInput, UpdateServerInput, WordFilterInput } from '@ezydc/shared';
import { CurrentUser } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { ModerationService } from './moderation.service';

const Id = new ZodPipe(IdParam);

@Controller('servers/:id')
export class ModerationController {
  constructor(private readonly moderation: ModerationService) {}

  @HttpCode(204) @Patch()
  update(@Param('id', Id) id: string, @CurrentUser() me: string, @Body(new ZodPipe(UpdateServerInput)) body: UpdateServerInput) { return this.moderation.updateServer(id, me, body); }

  @HttpCode(204) @Post('members/:userId/kick')
  kick(@Param('id', Id) id: string, @Param('userId', Id) userId: string, @CurrentUser() me: string, @Body(new ZodPipe(ModerationInput)) body: ModerationInput) { return this.moderation.kick(id, me, userId, body.reason); }

  @HttpCode(204) @Put('members/:userId/timeout')
  timeout(@Param('id', Id) id: string, @Param('userId', Id) userId: string, @CurrentUser() me: string, @Body(new ZodPipe(TimeoutInput)) body: TimeoutInput) { return this.moderation.timeout(id, me, userId, body); }

  @Get('bans')
  bans(@Param('id', Id) id: string, @CurrentUser() me: string) { return this.moderation.bans(id, me); }

  @HttpCode(204) @Put('bans/:userId')
  ban(@Param('id', Id) id: string, @Param('userId', Id) userId: string, @CurrentUser() me: string, @Body(new ZodPipe(ModerationInput)) body: ModerationInput) { return this.moderation.ban(id, me, userId, body.reason); }

  @HttpCode(204) @Delete('bans/:userId')
  unban(@Param('id', Id) id: string, @Param('userId', Id) userId: string, @CurrentUser() me: string) { return this.moderation.unban(id, me, userId); }

  @Get('word-filters')
  words(@Param('id', Id) id: string, @CurrentUser() me: string) { return this.moderation.words(id, me); }

  @Post('word-filters')
  addWord(@Param('id', Id) id: string, @CurrentUser() me: string, @Body(new ZodPipe(WordFilterInput)) body: WordFilterInput) { return this.moderation.addWord(id, me, body.pattern); }

  @HttpCode(204) @Delete('word-filters/:wordId')
  removeWord(@Param('id', Id) id: string, @Param('wordId', Id) wordId: string, @CurrentUser() me: string) { return this.moderation.removeWord(id, me, wordId); }

  @Get('audit-log')
  audit(@Param('id', Id) id: string, @CurrentUser() me: string) { return this.moderation.auditLog(id, me); }
}
