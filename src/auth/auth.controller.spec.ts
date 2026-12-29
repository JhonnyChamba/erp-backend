import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { CreateUsersUseCase } from 'src/modules/users/application/use-cases/create-users.use-case';
import { AccessControlService } from './access-control.service';
import { UsersOrmEntity } from 'src/modules/users/infrastructure/persistence/users.orm-entity';

describe('AuthController', () => {
	let controller: AuthController;

	beforeEach(async () => {
		const module: TestingModule = await Test.createTestingModule({
			controllers: [AuthController],
			providers: [
				{ provide: AuthService, useValue: { login: jest.fn(), requestPasswordReset: jest.fn(), resetPassword: jest.fn() } },
				{ provide: CreateUsersUseCase, useValue: { execute: jest.fn() } },
				{ provide: AccessControlService, useValue: { canAccessCompany: jest.fn(), isSuperAdmin: jest.fn(), getUserCompanyAccess: jest.fn() } },
				{ provide: getRepositoryToken(UsersOrmEntity), useValue: { findOne: jest.fn(), save: jest.fn() } },
			],
		}).compile();

		controller = module.get<AuthController>(AuthController);
	});

	it('should be defined', () => {
		expect(controller).toBeDefined();
	});
});
