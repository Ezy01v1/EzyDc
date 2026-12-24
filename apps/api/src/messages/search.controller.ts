import { Controller, Get, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { SearchMessagesQuery } from '@ezydc/shared';
import { CurrentUser } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { SearchService } from './search.service';

@Controller('search')
export class SearchController {
  constructor(private readonly search: SearchService) {}

  @Throttle({ default: { limit: 40, ttl: 60_000 } })
  @Get('messages')
  messages(@CurrentUser() userId: string, @Query(new ZodPipe(SearchMessagesQuery)) q: SearchMessagesQuery) { return this.search.messages(userId, q); }
}
