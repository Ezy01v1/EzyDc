import { Module } from '@nestjs/common';
import { ChannelsController } from './channels.controller';
import { ChannelsService } from './channels.service';
import { VoiceController } from './voice.controller';

@Module({
  controllers: [ChannelsController, VoiceController],
  providers: [ChannelsService],
})
export class ChannelsModule {}
