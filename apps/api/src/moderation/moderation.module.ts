import { Module } from '@nestjs/common';
import { ChannelsModule } from '../channels/channels.module';
import { MessageRulesService } from './message-rules.service';
import { ModerationController } from './moderation.controller';
import { ModerationService } from './moderation.service';

@Module({ imports: [ChannelsModule], controllers: [ModerationController], providers: [ModerationService, MessageRulesService], exports: [MessageRulesService] })
export class ModerationModule {}
