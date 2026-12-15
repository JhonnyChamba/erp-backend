import { Injectable } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import { MailTransport, SendMailOptions, SendMailResult, SmtpConfig } from './mail.transport';

@Injectable()
export class SmtpMailTransport implements MailTransport {
	private resolveEnvSmtp(): SmtpConfig | null {
		const host = (process.env.SMTP_HOST || '').trim();
		if (!host) return null;
		const port = Number(process.env.SMTP_PORT || 587);
		const secure = String(process.env.SMTP_SECURE || 'false').toLowerCase() === 'true';
		const user = (process.env.SMTP_USER || '').trim() || undefined;
		const pass = process.env.SMTP_PASSWORD || undefined;
		const fromName = (process.env.SMTP_FROM_NAME || 'Deskounta Facturación').trim();
		const fromEmail = (process.env.SMTP_FROM_EMAIL || user || 'no-reply@deskounta.com').trim();
		return { host, port, secure, user, pass, fromName, fromEmail };
	}

	async sendMail(options: SendMailOptions): Promise<SendMailResult> {
		const config = options.smtpConfig ?? this.resolveEnvSmtp();
		if (!config || !config.host) {
			return { sent: false, skipped: true, reason: 'SMTP no configurado' };
		}

		const transporter = nodemailer.createTransport({
			host: config.host,
			port: config.port,
			secure: config.secure,
			auth: config.user ? { user: config.user, pass: config.pass || '' } : undefined,
			connectionTimeout: 15_000,
			greetingTimeout: 15_000,
			socketTimeout: 20_000,
		});

		await transporter.sendMail({
			from: `"${config.fromName.replace(/"/g, '')}" <${config.fromEmail}>`,
			to: options.to,
			subject: options.subject,
			html: options.html,
			attachments: options.attachments,
		});

		return { sent: true };
	}
}
