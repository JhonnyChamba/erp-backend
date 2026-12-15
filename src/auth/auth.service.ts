import { FindUserByEmailUseCase } from 'src/modules/users/application/use-cases/login-get-users.use-case';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as argon2 from 'argon2';
import { UsersOrmEntity } from 'src/modules/users/infrastructure/persistence/users.orm-entity';
import { AuthLoginAttemptOrmEntity } from './entities/auth-login-attempt.orm-entity';

@Injectable()
export class AuthService {
	constructor(
		private readonly findUserByEmailUseCase: FindUserByEmailUseCase,
		private jwtService: JwtService,
		@InjectRepository(UsersOrmEntity)
		private readonly usersRepo: Repository<UsersOrmEntity>,
		@InjectRepository(AuthLoginAttemptOrmEntity)
		private readonly loginAttemptRepo: Repository<AuthLoginAttemptOrmEntity>,
	) { }

	private getMaxFailedAttempts(): number {
		const val = Number(process.env.LOGIN_MAX_ATTEMPTS || 5);
		return Number.isFinite(val) && val > 0 ? Math.floor(val) : 5;
	}

	private getLockMinutes(): number {
		const val = Number(process.env.LOGIN_LOCK_MINUTES || 15);
		return Number.isFinite(val) && val > 0 ? Math.floor(val) : 15;
	}

	private async recordAttempt(
		email: string,
		userId: number | null,
		ipAddress: string | null,
		success: boolean,
		reason: string | null,
	): Promise<void> {
		try {
			await this.loginAttemptRepo.save(
				this.loginAttemptRepo.create({
					email: String(email || '').trim().toLowerCase().slice(0, 180),
					user_id: userId,
					ip_address: ipAddress ? String(ipAddress).slice(0, 64) : null,
					success,
					reason,
				}),
			);
		} catch {
			// Nunca bloquear el flujo de login si falla el registro de auditoría
		}
	}

	async login(email: string, password: string, ipAddress: string | null = null) {
		const normalizedEmail = String(email || '').trim().toLowerCase();
		const user = await this.findUserByEmailUseCase.execute(email);

		if (!user || !user.password) {
			await this.recordAttempt(normalizedEmail, null, ipAddress, false, 'USER_NOT_FOUND');
			throw new UnauthorizedException('Credenciales inválidas');
		}

		const securityRow = await this.usersRepo.findOne({
			where: { id: user.id },
			select: ['id', 'failed_login_attempts', 'locked_until'],
		});

		const now = new Date();
		if (securityRow?.locked_until && new Date(securityRow.locked_until) > now) {
			const remainingMin = Math.max(
				1,
				Math.ceil((new Date(securityRow.locked_until).getTime() - now.getTime()) / 60000),
			);
			await this.recordAttempt(normalizedEmail, user.id, ipAddress, false, 'ACCOUNT_LOCKED');
			throw new UnauthorizedException(
				`Cuenta bloqueada temporalmente por varios intentos fallidos. Intenta nuevamente en ${remainingMin} minuto(s).`,
			);
		}

		const isMatch = await argon2.verify(user.password, password);

		if (!isMatch) {
			const maxAttempts = this.getMaxFailedAttempts();
			const lockMinutes = this.getLockMinutes();
			const nextAttempts = Number(securityRow?.failed_login_attempts || 0) + 1;
			const shouldLock = nextAttempts >= maxAttempts;
			const lockedUntil = shouldLock ? new Date(now.getTime() + lockMinutes * 60_000) : null;

			await this.usersRepo.update(
				{ id: user.id },
				{
					failed_login_attempts: shouldLock ? 0 : nextAttempts,
					locked_until: lockedUntil,
				},
			);
			await this.recordAttempt(
				normalizedEmail,
				user.id,
				ipAddress,
				false,
				shouldLock ? 'LOCKED_MAX_ATTEMPTS' : 'INVALID_PASSWORD',
			);

			if (shouldLock) {
				throw new UnauthorizedException(
					`Demasiados intentos fallidos. Tu cuenta fue bloqueada por ${lockMinutes} minutos.`,
				);
			}
			throw new UnauthorizedException('Credenciales inválidas');
		}

		if (!user.enabled) {
			await this.recordAttempt(normalizedEmail, user.id, ipAddress, false, 'USER_DISABLED');
			throw new UnauthorizedException('Usuario Inactivo');
		}

		if (user.deleted) {
			await this.recordAttempt(normalizedEmail, user.id, ipAddress, false, 'USER_DELETED');
			throw new UnauthorizedException('Usuario Eliminado.');
		}

		if (securityRow && (securityRow.failed_login_attempts > 0 || securityRow.locked_until)) {
			await this.usersRepo.update(
				{ id: user.id },
				{ failed_login_attempts: 0, locked_until: null },
			);
		}
		await this.recordAttempt(normalizedEmail, user.id, ipAddress, true, null);

		const isSuperAdmin = user.super_admin || user.developer || false;

		const jwtPhotoUrl = user.photo_url && !user.photo_url.startsWith('data:') && user.photo_url.length < 500
			? user.photo_url
			: null;

		const payload = {
			user_id: user.id,
			user_name: `${user.name_user} ${user.last_name_user}`,
			developer: user.developer,
			super_admin: isSuperAdmin,
			multi_company: user.multi_company,
			theme_color: user.theme_color || 'Blue_Theme',
			theme_mode: (user as any).theme_mode || 'dark',
			company_id: user.companyId,
			photo_url: jwtPhotoUrl,
		};

		return {
			access_token: this.jwtService.sign(payload),
			theme_color: user.theme_color || 'Blue_Theme',
			theme_mode: (user as any).theme_mode || 'dark',
			photo_url: user.photo_url || null,
			super_admin: isSuperAdmin,
			multi_company: user.multi_company,
		};
	}
}
