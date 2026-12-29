import { BadRequestException } from '@nestjs/common';
import { createHash } from 'crypto';
import * as argon2 from 'argon2';
import { AuthService } from './auth.service';

describe('AuthService - recuperación de contraseña', () => {
	const makeService = () => {
		const usersRepo: any = {
			findOne: jest.fn(),
			update: jest.fn().mockResolvedValue({ affected: 1 }),
		};
		const loginAttemptRepo: any = {
			create: jest.fn((x) => x),
			save: jest.fn().mockResolvedValue(undefined),
		};
		const passwordResetRepo: any = {
			update: jest.fn().mockResolvedValue({ affected: 1 }),
			create: jest.fn((x) => x),
			save: jest.fn(async (x) => ({ ...x, id: 1 })),
			findOne: jest.fn(),
		};
		const mailTransport: any = {
			sendMail: jest.fn().mockResolvedValue({ sent: true }),
		};

		const service = new AuthService(
			{ execute: jest.fn() } as any,
			{ sign: jest.fn() } as any,
			usersRepo,
			loginAttemptRepo,
			passwordResetRepo,
			mailTransport,
		);

		return { service, usersRepo, passwordResetRepo, mailTransport };
	};

	it('devuelve respuesta genérica si el correo no existe y no envía correo', async () => {
		const { service, usersRepo, passwordResetRepo, mailTransport } = makeService();
		usersRepo.findOne.mockResolvedValue(null);

		const res = await service.requestPasswordReset('noexiste@empresa.com', '127.0.0.1');
		expect(res.message).toContain('Si el correo está registrado');
		expect(passwordResetRepo.save).not.toHaveBeenCalled();
		expect(mailTransport.sendMail).not.toHaveBeenCalled();
	});

	it('guarda el token hasheado (SHA-256), invalida previos y envía enlace por correo', async () => {
		const { service, usersRepo, passwordResetRepo, mailTransport } = makeService();
		usersRepo.findOne.mockResolvedValue({
			id: 7,
			email: 'usuario@empresa.com',
			name_user: 'Ana',
			last_name_user: 'Pérez',
		});

		const res = await service.requestPasswordReset('usuario@empresa.com', '127.0.0.1');
		expect(res.message).toContain('Si el correo está registrado');
		expect(passwordResetRepo.update).toHaveBeenCalled();
		expect(passwordResetRepo.save).toHaveBeenCalledTimes(1);

		const savedToken = passwordResetRepo.save.mock.calls[0][0];
		expect(savedToken.token_hash).toHaveLength(64);
		expect(mailTransport.sendMail).toHaveBeenCalledTimes(1);
		const mailArgs = mailTransport.sendMail.mock.calls[0][0];
		expect(mailArgs.to).toBe('usuario@empresa.com');
		expect(mailArgs.html).toContain('/reset-password?token=');
	});

	it('rechaza token expirado o inválido al restablecer', async () => {
		const { service, passwordResetRepo } = makeService();
		passwordResetRepo.findOne.mockResolvedValue({
			id: 1,
			user_id: 7,
			token_hash: createHash('sha256').update('tok').digest('hex'),
			expires_at: new Date(Date.now() - 60_000),
			used_at: null,
		});

		await expect(service.resetPassword('tok', 'NuevaClave123')).rejects.toThrow(BadRequestException);
	});

	it('actualiza contraseña con argon2 y marca el token como usado (un solo uso)', async () => {
		const { service, usersRepo, passwordResetRepo } = makeService();
		const rawToken = 'token-valido-123';
		passwordResetRepo.findOne.mockResolvedValue({
			id: 5,
			user_id: 7,
			token_hash: createHash('sha256').update(rawToken).digest('hex'),
			expires_at: new Date(Date.now() + 15 * 60_000),
			used_at: null,
		});
		usersRepo.findOne.mockResolvedValue({ id: 7, locked_until: null });

		const res = await service.resetPassword(rawToken, 'NuevaClave123!');
		expect(res.message).toContain('Contraseña actualizada');
		expect(passwordResetRepo.update).toHaveBeenCalledWith(
			{ id: 5, used_at: expect.anything() },
			{ used_at: expect.any(Date) },
		);
		const updatedPassword = usersRepo.update.mock.calls[0][1].password;
		expect(await argon2.verify(updatedPassword, 'NuevaClave123!')).toBe(true);
	});
});
