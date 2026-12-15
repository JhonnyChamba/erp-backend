export interface EmailAttachment {
	filename: string;
	content: Buffer | string;
	contentType?: string;
}

export interface SmtpConfig {
	host: string;
	port: number;
	secure: boolean;
	user?: string;
	pass?: string;
	fromName: string;
	fromEmail: string;
}

export interface SendMailOptions {
	to: string;
	subject: string;
	html: string;
	attachments?: EmailAttachment[];
	smtpConfig?: SmtpConfig | null;
}

export interface SendMailResult {
	sent: boolean;
	skipped?: boolean;
	reason?: string;
}

export const MAIL_TRANSPORT = Symbol('MAIL_TRANSPORT');

export interface MailTransport {
	sendMail(options: SendMailOptions): Promise<SendMailResult>;
}
