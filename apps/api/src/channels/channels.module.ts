import { Module } from '@nestjs/common';
import { ChannelsController } from './channels.controller';
import { ChannelsService } from './channels.service';
import { MusicService } from './music.service';
import { VoiceController } from './voice.controller';
import { VoiceService } from './voice.service';

@Module({
  controllers: [ChannelsController, VoiceController],
  providers: [ChannelsService, VoiceService, MusicService],
  exports: [VoiceService],
})
export class ChannelsModule {}
