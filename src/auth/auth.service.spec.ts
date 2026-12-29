import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { AuthService } from './auth.service';
import { FindUserByEmailUseCase } from 'src/modules/users/application/use-cases/login-get-users.use-case';
import { UsersOrmEntity } from 'src/modules/users/infrastructure/persistence/users.orm-entity';
import { AuthLoginAttemptOrmEntity } from './entities/auth-login-attempt.orm-entity';
import { PasswordResetTokenOrmEntity } from './entities/password-reset-token.orm-entity';
import { MAIL_TRANSPORT } from 'src/modules/mail/mail.transport';

describe('AuthService', () => {
	let service: AuthService;

	beforeEach(async () => {
		const module: TestingModule = await Test.createTestingModule({
			providers: [
				AuthService,
				{ provide: FindUserByEmailUseCase, useValue: { execute: jest.fn() } },
				{ provide: JwtService, useValue: { sign: jest.fn() } },
				{ provide: getRepositoryToken(UsersOrmEntity), useValue: { findOne: jest.fn(), update: jest.fn() } },
				{ provide: getRepositoryToken(AuthLoginAttemptOrmEntity), useValue: { create: jest.fn(), save: jest.fn() } },
				{ provide: getRepositoryToken(PasswordResetTokenOrmEntity), useValue: { findOne: jest.fn(), create: jest.fn(), save: jest.fn(), update: jest.fn() } },
				{ provide: MAIL_TRANSPORT, useValue: { sendMail: jest.fn() } },
			],
		}).compile();

		service = module.get<AuthService>(AuthService);
	});

	it('should be defined', () => {
		expect(service).toBeDefined();
	});
});
