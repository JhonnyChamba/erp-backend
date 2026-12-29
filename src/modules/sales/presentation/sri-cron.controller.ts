import { Controller, Get, Headers, Post, UnauthorizedException } from '@nestjs/common';
import { timingSafeEqual } from 'crypto';
import { SriAuthorizationPollerService } from '../application/sri-authorization-poller.service';

@Controller('sri/cron')
export class SriCronController {
	constructor(private readonly poller: SriAuthorizationPollerService) {}

	private assertValidSecret(cronSecretHeader?: string, authorizationHeader?: string): void {
		const expected = process.env.CRON_SECRET;
		if (!expected) {
			throw new UnauthorizedException('CRON_SECRET inválido o no configurado.');
		}

		let provided = (cronSecretHeader || '').trim();
		if (!provided && authorizationHeader) {
			const match = /^Bearer\s+(.+)$/i.exec(authorizationHeader.trim());
			if (match) {
				provided = match[1].trim();
			}
		}

		if (!provided) {
			throw new UnauthorizedException('CRON_SECRET inválido o no configurado.');
		}

		const providedBuf = Buffer.from(provided, 'utf8');
		const expectedBuf = Buffer.from(expected, 'utf8');
		if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
			throw new UnauthorizedException('CRON_SECRET inválido o no configurado.');
		}
	}

	@Get('poll')
	async pollGet(
		@Headers('authorization') authorization?: string,
		@Headers('x-cron-secret') secret?: string,
	) {
		this.assertValidSecret(secret, authorization);
		return this.poller.pollPendingDocuments('CRON');
	}

	@Post('poll')
	async poll(
		@Headers('x-cron-secret') secret?: string,
		@Headers('authorization') authorization?: string,
	) {
		this.assertValidSecret(secret, authorization);
		return this.poller.pollPendingDocuments('CRON');
	}
}
