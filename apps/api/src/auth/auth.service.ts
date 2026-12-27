import { createHash, randomBytes } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { hash, verify } from '@node-rs/argon2';
import type { LoginInput, RegisterInput, UserSelf } from '@ezydc/shared';
import { Prisma, type User } from '@prisma/client';
import { safeEqual } from '../common/csrf.middleware';
import { toUserSelf } from '../common/mappers';
import { UUID_RE } from '../common/random';
import { MailService } from './mail.service';
import { APP_CONFIG, type AppConfig } from '../config/config';
import { PrismaService } from '../core/prisma.service';
import { RealtimeService } from '../core/realtime.service';

/** Parámetros argon2id recomendados por OWASP (19 MiB, 2 iteraciones). */
const ARGON = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;
/** Ventana en la que el refresh anterior sigue valiendo (pestañas que refrescan a la vez). */
const ROTATION_GRACE_MS = 30_000;

export interface Tokens {
  access: string;
  /** null cuando se usó la ventana de gracia: la cookie nueva ya la fijó la otra pestaña. */
  refresh: string | null;
}

export interface ClientMeta {
  userAgent?: string;
  ip?: string;
}

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

@Injectable()
export class AuthService {
  private readonly log = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly realtime: RealtimeService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly mail: MailService,
  ) {}

  async register(input: RegisterInput, meta: ClientMeta): Promise<{ user: UserSelf; tokens: Tokens }> {
    // Antes que nada: sin el código no se revela si el correo o el nombre ya existen.
    const required = this.cfg.REGISTRATION_CODE;
    if (required && !safeEqual(required, input.code ?? '')) throw new ForbiddenException('El código no es correcto');
    const passwordHash = await hash(input.password, ARGON);
    try {
      const user = await this.prisma.user.create({
        data: {
          email: input.email,
          username: input.username,
          passwordHash,
          settings: { create: {} },
        },
      });
      return { user: toUserSelf(user), tokens: await this.issue(user.id, meta) };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('El email o el nombre de usuario ya están en uso');
      }
      throw e;
    }
  }

  /**
   * Primer paso. Con 2FA activo NO crea sesión: devuelve `mfaUserId` y el controlador
   * emite un ticket que solo se canjea junto al código (ver TwoFactorService).
   */
  async login(
    input: LoginInput,
    meta: ClientMeta,
  ): Promise<{ user: UserSelf; tokens: Tokens } | { mfaUserId: string }> {
    const user = await this.prisma.user.findUnique({ where: { email: input.email } });
    // Si no existe, igualamos el tiempo de respuesta para no filtrar qué emails están registrados.
    const ok = user ? await verify(user.passwordHash, input.password) : (await hash(input.password, ARGON), false);
    if (!user || !ok) throw new UnauthorizedException('Email o contraseña incorrectos');
    if (user.totpEnabled) return { mfaUserId: user.id };
    return { user: toUserSelf(user), tokens: await this.issue(user.id, meta) };
  }

  /** Crea la sesión tras superar el segundo factor. */
  async completeLogin(user: User, meta: ClientMeta): Promise<{ user: UserSelf; tokens: Tokens }> {
    return { user: toUserSelf(user), tokens: await this.issue(user.id, meta) };
  }

  /** Rota el refresh token. Reutilizar uno ya rotado revoca TODAS las sesiones (robo probable). */
  async refresh(token: string): Promise<Tokens> {
    const [sessionId, secret] = token.split('.');
    if (!sessionId || !secret || !UUID_RE.test(sessionId)) throw new UnauthorizedException();

    const s = await this.prisma.session.findUnique({ where: { id: sessionId } });
    if (!s || s.revokedAt || s.expiresAt < new Date()) throw new UnauthorizedException();

    const h = sha256(secret);
    if (h !== s.tokenHash) {
      const inGrace =
        s.prevTokenHash === h && s.rotatedAt && Date.now() - s.rotatedAt.getTime() < ROTATION_GRACE_MS;
      if (inGrace) return { access: this.signAccess(s.userId, s.id), refresh: null };
      await this.revokeSessions(s.userId, '');
      throw new UnauthorizedException('Sesión revocada');
    }

    const next = randomBytes(32).toString('base64url');
    const rotated = await this.prisma.session.updateMany({
      where: { id: s.id, tokenHash: h, revokedAt: null, expiresAt: { gt: new Date() } },
      data: { tokenHash: sha256(next), prevTokenHash: s.tokenHash, rotatedAt: new Date(), lastUsedAt: new Date() },
    });
    if (!rotated.count) {
      const latest = await this.prisma.session.findUnique({ where: { id: s.id } });
      if (!latest || latest.revokedAt || latest.expiresAt <= new Date() || latest.prevTokenHash !== h || !latest.rotatedAt || Date.now() - latest.rotatedAt.getTime() >= ROTATION_GRACE_MS) throw new UnauthorizedException();
      return { access: this.signAccess(s.userId, s.id), refresh: null };
    }
    return { access: this.signAccess(s.userId, s.id), refresh: `${s.id}.${next}` };
  }

  async logout(token: string | undefined): Promise<void> {
    const [sessionId, secret] = token?.split('.') ?? [];
    if (!sessionId || !secret || !UUID_RE.test(sessionId)) return;
    const s = await this.prisma.session.findUnique({ where: { id: sessionId } });
    if (!s || (s.tokenHash !== sha256(secret) && s.prevTokenHash !== sha256(secret))) return;
    await this.revokeSessions(s.userId, '', sessionId);
  }

  /** JWT de 60 s para el handshake del WebSocket (audiencia distinta: no sirve contra la API). */
  signSocketToken(userId: string, sessionId: string): string {
    return this.jwt.sign({ sub: userId, sid: sessionId }, { audience: 'ws', expiresIn: 60 });
  }

  private signAccess(userId: string, sessionId: string): string {
    return this.jwt.sign({ sub: userId, sid: sessionId }, { audience: 'api', expiresIn: this.cfg.ACCESS_TOKEN_TTL });
  }

  async sessions(userId: string, currentId: string) {
    const rows = await this.prisma.session.findMany({ where: { userId, revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { lastUsedAt: 'desc' }, select: { id: true, userAgent: true, ip: true, createdAt: true, lastUsedAt: true } });
    return rows.map((s) => ({ ...s, current: s.id === currentId }));
  }

  async revokeSessions(userId: string, currentId: string, sessionId?: string): Promise<void> {
    const rows = await this.prisma.session.findMany({ where: { userId, revokedAt: null, ...(sessionId ? { id: sessionId } : currentId ? { id: { not: currentId } } : {}) }, select: { id: true } });
    await this.prisma.session.updateMany({ where: { userId, id: { in: rows.map((s) => s.id) } }, data: { revokedAt: new Date() } });
    for (const s of rows) this.realtime.server?.in(`session:${s.id}`).disconnectSockets(true);
  }

  async changePassword(userId: string, password: string, newPassword: string, currentId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !(await verify(user.passwordHash, password))) throw new UnauthorizedException('Contraseña incorrecta');
    const passwordHash = await hash(newPassword, ARGON);
    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash } });
    await this.revokeSessions(userId, currentId);
  }

  /** Huella de la contraseña actual: al cambiarla, los enlaces anteriores dejan de valer. */
  private fingerprint = (passwordHash: string) => sha256(`reset:${passwordHash}`).slice(0, 32);

  /** Nunca dice si el correo existe: ni en la respuesta ni en lo que tarda. */
  requestReset(email: string): void {
    void (async () => {
      const user = await this.prisma.user.findUnique({ where: { email }, select: { id: true, passwordHash: true } });
      if (!user) return;
      const token = this.jwt.sign({ sub: user.id, fp: this.fingerprint(user.passwordHash) }, { audience: 'reset', expiresIn: 1800 });
      // Tras la almohadilla: el navegador no lo envía a ningún servidor ni lo deja en registros.
      const link = `${this.cfg.CORS_ORIGINS[0]}/recuperar#${token}`;
      await this.mail.send(email, 'Cambia tu contraseña de ezyDC', `Has pedido cambiar tu contraseña de ezyDC.\n\nAbre este enlace antes de 30 minutos:\n${link}\n\nSi no has sido tú, ignora este correo: tu contraseña no cambia.`);
    })().catch((e: unknown) => this.log.error(e instanceof Error ? e.message : 'correo'));
  }

  async resetPassword(token: string, password: string): Promise<void> {
    const invalid = () => new BadRequestException('El enlace ha caducado o ya se ha usado. Pide otro.');
    let payload: { sub: string; fp: string };
    try {
      payload = this.jwt.verify(token, { audience: 'reset' });
    } catch {
      throw invalid();
    }
    const user = await this.prisma.user.findUnique({ where: { id: payload.sub }, select: { passwordHash: true } });
    if (!user || !safeEqual(this.fingerprint(user.passwordHash), payload.fp)) throw invalid();
    const passwordHash = await hash(password, ARGON);
    // Condición sobre el hash anterior: dos usos simultáneos del enlace, solo gana uno.
    const { count } = await this.prisma.user.updateMany({ where: { id: payload.sub, passwordHash: user.passwordHash }, data: { passwordHash } });
    if (!count) throw invalid();
    await this.revokeSessions(payload.sub, '');
  }

  private async issue(userId: string, meta: ClientMeta): Promise<Tokens> {
    const secret = randomBytes(32).toString('base64url');
    const session = await this.prisma.session.create({
      data: {
        userId,
        tokenHash: sha256(secret),
        expiresAt: new Date(Date.now() + this.cfg.REFRESH_TOKEN_TTL_DAYS * 86400_000),
        userAgent: meta.userAgent?.slice(0, 256),
        ip: meta.ip?.slice(0, 64),
      },
    });
    return { access: this.signAccess(userId, session.id), refresh: `${session.id}.${secret}` };
  }
}
