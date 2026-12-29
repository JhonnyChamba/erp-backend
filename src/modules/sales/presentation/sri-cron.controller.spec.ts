import { UnauthorizedException } from '@nestjs/common';
import { SriCronController } from './sri-cron.controller';
import { SriAuthorizationPollerService } from '../application/sri-authorization-poller.service';

describe('SriCronController', () => {
	let controller: SriCronController;
	let poller: { pollPendingDocuments: jest.Mock };
	const originalEnv = process.env.CRON_SECRET;

	beforeEach(() => {
		process.env.CRON_SECRET = 'super-secret-cron-token';
		poller = {
			pollPendingDocuments: jest.fn().mockResolvedValue({
				checked: 3,
				authorized: 2,
				emailsRetried: 1,
			}),
		};
		controller = new SriCronController(poller as unknown as SriAuthorizationPollerService);
	});

	afterAll(() => {
		if (originalEnv === undefined) {
			delete process.env.CRON_SECRET;
		} else {
			process.env.CRON_SECRET = originalEnv;
		}
	});

	it('acepta GET con Authorization Bearer válido y devuelve conteo', async () => {
		const res = await controller.pollGet('Bearer super-secret-cron-token');
		expect(poller.pollPendingDocuments).toHaveBeenCalledWith('CRON');
		expect(res).toEqual({ checked: 3, authorized: 2, emailsRetried: 1 });
	});

	it('acepta POST con x-cron-secret válido', async () => {
		const res = await controller.poll('super-secret-cron-token');
		expect(poller.pollPendingDocuments).toHaveBeenCalledWith('CRON');
		expect(res).toEqual({ checked: 3, authorized: 2, emailsRetried: 1 });
	});

	it('rechaza con 401 si el secreto es inválido', async () => {
		await expect(controller.pollGet('Bearer wrong-secret-value!')).rejects.toThrow(UnauthorizedException);
		await expect(controller.poll('short')).rejects.toThrow(UnauthorizedException);
		expect(poller.pollPendingDocuments).not.toHaveBeenCalled();
	});

	it('rechaza con 401 si el secreto está ausente o CRON_SECRET no está configurado', async () => {
		await expect(controller.pollGet(undefined, undefined)).rejects.toThrow(UnauthorizedException);
		delete process.env.CRON_SECRET;
		await expect(controller.pollGet('Bearer super-secret-cron-token')).rejects.toThrow(UnauthorizedException);
	});
});
