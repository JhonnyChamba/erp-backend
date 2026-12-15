import { Controller, Headers, Post, UnauthorizedException } from '@nestjs/common';
import { SriAuthorizationPollerService } from '../application/sri-authorization-poller.service';

@Controller('sri/cron')
export class SriCronController {
	constructor(private readonly poller: SriAuthorizationPollerService) {}

	@Post('poll')
	async poll(@Headers('x-cron-secret') secret?: string) {
		const expected = process.env.CRON_SECRET;
		if (!expected || secret !== expected) {
			throw new UnauthorizedException('CRON_SECRET inválido o no configurado.');
		}
		return this.poller.pollPendingDocuments('CRON');
	}
}
