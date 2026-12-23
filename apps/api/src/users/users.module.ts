import { Module } from '@nestjs/common';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { RelationshipsService } from './relationships.service';
import { RelationshipsController } from './relationships.controller';

@Module({
  controllers: [RelationshipsController, UsersController],
  providers: [UsersService, RelationshipsService],
  exports: [UsersService],
})
export class UsersModule {}
