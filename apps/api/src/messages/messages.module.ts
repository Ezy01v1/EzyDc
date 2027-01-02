import { MessageActionsController } from './message-actions.controller';
import { Module } from '@nestjs/common';
import { EmojisModule } from '../emojis/emojis.module';
import { PreviewsService } from '../previews/previews.service';
import { MessagesController } from './messages.controller';
import { MentionsService } from './mentions.service';
import { ModerationModule } from '../moderation/moderation.module';
import { SearchController } from './search.controller';
import { SearchService } from './search.service';
import { MessagesService } from './messages.service';
import { ReactionsService } from './reactions.service';
import { MentionsController } from './mentions.controller';
import { PreviewImagesController } from '../previews/images.controller';

@Module({
  imports: [EmojisModule, ModerationModule],
  controllers: [MessagesController, MessageActionsController, MentionsController, PreviewImagesController, SearchController],
  providers: [MessagesService, MentionsService, ReactionsService, PreviewsService, SearchService],
  exports: [MessagesService],
})
export class MessagesModule {}
