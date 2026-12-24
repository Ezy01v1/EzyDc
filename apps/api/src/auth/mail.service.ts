import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/config';

/** Correo por la API HTTPS de Brevo (no necesita puertos SMTP). Sin clave, no se envía nada. */
@Injectable()
export class MailService {
  private readonly log = new Logger(MailService.name);
  constructor(@Inject(APP_CONFIG) private readonly cfg: AppConfig) {}

  async send(to: string, subject: string, text: string): Promise<void> {
    if (!this.cfg.BREVO_API_KEY || !this.cfg.MAIL_FROM) return;
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': this.cfg.BREVO_API_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({ sender: { name: 'ezyDC', email: this.cfg.MAIL_FROM }, to: [{ email: to }], subject, textContent: text }),
      signal: AbortSignal.timeout(10_000),
    });
    // Sin el destinatario ni el contenido: el enlace es secreto.
    if (!res.ok) this.log.error(`Brevo respondió ${res.status}`);
  }
}
