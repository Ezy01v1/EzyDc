import { type CanActivate, type ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { IS_PUBLIC } from './decorators';
import { PrismaService } from '../core/prisma.service';

/** Guard global: valida el access JWT (cookie httpOnly o Authorization: Bearer). */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (ctx.getType() !== 'http') return true; // el gateway autentica en el handshake

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()]);
    const req = ctx.switchToHttp().getRequest<Request>();
    const cookies = req.cookies as Record<string, string | undefined>;
    const bearer = req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.slice(7)
      : undefined;
    const token = cookies.access_token ?? bearer;

    if (token) {
      try {
        const payload = this.jwt.verify<{ sub: string; sid: string }>(token, { audience: 'api' });
        if (!payload.sid) throw new UnauthorizedException();
        const session = await this.prisma.session.findUnique({ where: { id: payload.sid } });
        if (!session || session.userId !== payload.sub || session.revokedAt || session.expiresAt <= new Date()) throw new UnauthorizedException();
        req.user = { id: payload.sub, sessionId: payload.sid };
        return true;
      } catch {
        /* expirado o inválido */
      }
    }
    if (isPublic) return true;
    throw new UnauthorizedException();
  }
}
