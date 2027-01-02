import { Module } from '@nestjs/common';
import { ChannelsModule } from '../channels/channels.module';
import { MessagesModule } from '../messages/messages.module';
import { CallsController } from './calls.controller';
import { CallsService } from './calls.service';

@Module({
  imports: [ChannelsModule, MessagesModule],
  controllers: [CallsController],
  providers: [CallsService],
})
export class CallsModule {}
