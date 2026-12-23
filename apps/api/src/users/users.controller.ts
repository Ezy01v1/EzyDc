import { Body, Controller, Delete, Get, Param, Patch, Post, Put } from '@nestjs/common';
import { IdParam, UpdateProfileInput, ProfileImageKind, ProfileImageUploadInput, SetProfileImageInput, type ServerSummary, type UserSelf } from '@ezydc/shared';
import { CurrentUser } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { UsersService } from './users.service';

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  me(@CurrentUser() userId: string): Promise<UserSelf> {
    return this.users.getSelf(userId);
  }

  @Patch('me')
  update(
    @CurrentUser() userId: string,
    @Body(new ZodPipe(UpdateProfileInput)) body: UpdateProfileInput,
  ): Promise<UserSelf> {
    return this.users.updateProfile(userId, body);
  }

  @Get(':id')
  get(@Param('id', new ZodPipe(IdParam)) id: string) {
    return this.users.getPublic(id);
  }

  @Get(':id/mutual-servers')
  mutualServers(@CurrentUser() me: string, @Param('id', new ZodPipe(IdParam)) id: string): Promise<ServerSummary[]> {
    return this.users.mutualServers(me, id);
  }

  @Post('me/images/:kind/uploads')
  uploadImage(@CurrentUser() userId: string, @Param('kind', new ZodPipe(ProfileImageKind)) kind: ProfileImageKind,
    @Body(new ZodPipe(ProfileImageUploadInput)) body: ProfileImageUploadInput) {
    return this.users.requestImageUpload(userId, kind, body);
  }

  @Put('me/images/:kind')
  setImage(@CurrentUser() userId: string, @Param('kind', new ZodPipe(ProfileImageKind)) kind: ProfileImageKind,
    @Body(new ZodPipe(SetProfileImageInput)) body: { uploadId: string }) {
    return this.users.setImage(userId, kind, body.uploadId);
  }

  @Delete('me/images/:kind')
  removeImage(@CurrentUser() userId: string, @Param('kind', new ZodPipe(ProfileImageKind)) kind: ProfileImageKind) {
    return this.users.removeImage(userId, kind);
  }
}
