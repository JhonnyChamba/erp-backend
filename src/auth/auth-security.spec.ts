import { UnauthorizedException } from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import * as argon2 from 'argon2';
import { AuthService } from './auth.service';
import { AppThrottlerGuard } from 'src/common/guards/app-throttler.guard';

describe('AuthSecurity & Throttler', () => {
	it('registra intentos fallidos y bloquea temporalmente la cuenta tras el máximo configurado', async () => {
		process.env.LOGIN_MAX_ATTEMPTS = '3';
		process.env.LOGIN_LOCK_MINUTES = '15';

		const passwordHash = await argon2.hash('CorrectPass123!');
		let failedAttempts = 0;
		let lockedUntil: Date | null = null;
		const attemptsLog: any[] = [];

		const findUserByEmailUseCase: any = {
			execute: jest.fn().mockResolvedValue({
				id: 9,
				email: 'user@deskounta.com',
				password: passwordHash,
				enabled: true,
				deleted: false,
				name_user: 'Test',
				last_name_user: 'User',
				companyId: 1,
			}),
		};
		const jwtService: any = { sign: jest.fn().mockReturnValue('mock-jwt') };
		const usersRepo: any = {
			findOne: jest.fn(async () => ({
				id: 9,
				failed_login_attempts: failedAttempts,
				locked_until: lockedUntil,
			})),
			update: jest.fn(async (_where: any, patch: any) => {
				if (patch.failed_login_attempts !== undefined) failedAttempts = patch.failed_login_attempts;
				if (patch.locked_until !== undefined) lockedUntil = patch.locked_until;
			}),
		};
		const loginAttemptRepo: any = {
			create: jest.fn((x) => x),
			save: jest.fn(async (x) => {
				attemptsLog.push(x);
				return x;
			}),
		};

		const authService = new AuthService(findUserByEmailUseCase, jwtService, usersRepo, loginAttemptRepo);

		await expect(authService.login('user@deskounta.com', 'Wrong1', '127.0.0.1')).rejects.toThrow(
			UnauthorizedException,
		);
		await expect(authService.login('user@deskounta.com', 'Wrong2', '127.0.0.1')).rejects.toThrow(
			UnauthorizedException,
		);
		// Tercer intento fallido bloquea la cuenta
		await expect(authService.login('user@deskounta.com', 'Wrong3', '127.0.0.1')).rejects.toThrow(
			/bloqueada/i,
		);
		expect(lockedUntil).not.toBeNull();
		// Incluso con la contraseña correcta sigue bloqueada mientras no expire
		await expect(authService.login('user@deskounta.com', 'CorrectPass123!', '127.0.0.1')).rejects.toThrow(
			/bloqueada/i,
		);
		expect(attemptsLog.some((a) => a.reason === 'LOCKED_MAX_ATTEMPTS')).toBe(true);
	});

	it('AppThrottlerGuard rastrea por usuario+IP cuando está autenticado y responde 429 claro', async () => {
		const guard = new AppThrottlerGuard({} as any, {} as any, {} as any);
		const anonTracker = await (guard as any).getTracker({ ip: '10.0.0.5' });
		const userTracker = await (guard as any).getTracker({ ip: '10.0.0.5', user: { user_id: 42 } });
		expect(anonTracker).toBe('ip:10.0.0.5');
		expect(userTracker).toBe('user:42:ip:10.0.0.5');

		await expect((guard as any).throwThrottlingException()).rejects.toThrow(ThrottlerException);
	});
});
