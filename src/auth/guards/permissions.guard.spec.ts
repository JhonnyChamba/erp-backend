import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionsGuard } from './permissions.guard';
import { AccessControlService } from '../access-control.service';

describe('PermissionsGuard', () => {
	let guard: PermissionsGuard;
	let reflector: { getAllAndOverride: jest.Mock };
	let accessControlService: {
		isSuperAdmin: jest.Mock;
		getUserCompanyAccess: jest.Mock;
	};

	const createContext = (reqOverrides: Record<string, any> = {}): ExecutionContext =>
		({
			getHandler: () => ({}),
			getClass: () => ({}),
			switchToHttp: () => ({
				getRequest: () => ({
					user: { user_id: 10, company_id: 2 },
					companyId: 2,
					headers: {},
					query: {},
					body: {},
					...reqOverrides,
				}),
			}),
		}) as unknown as ExecutionContext;

	beforeEach(() => {
		reflector = { getAllAndOverride: jest.fn() };
		accessControlService = {
			isSuperAdmin: jest.fn().mockResolvedValue(false),
			getUserCompanyAccess: jest.fn(),
		};
		guard = new PermissionsGuard(
			reflector as unknown as Reflector,
			accessControlService as unknown as AccessControlService,
		);
	});

	it('permite acceso cuando la ruta no requiere códigos', async () => {
		reflector.getAllAndOverride.mockReturnValue(undefined);
		await expect(guard.canActivate(createContext())).resolves.toBe(true);
	});

	it('permite acceso a superadmin aunque la empresa no tenga módulos asignados', async () => {
		reflector.getAllAndOverride.mockReturnValue(['MOD-002', '/compras']);
		accessControlService.isSuperAdmin.mockResolvedValue(true);

		await expect(guard.canActivate(createContext())).resolves.toBe(true);
		expect(accessControlService.getUserCompanyAccess).not.toHaveBeenCalled();
	});

	it('permite acceso cuando el módulo y el rol tienen el código o URL habilitada', async () => {
		reflector.getAllAndOverride.mockReturnValue(['MOD-001', '/ventas/facturas']);
		accessControlService.getUserCompanyAccess.mockResolvedValue({
			companyId: 2,
			isSuperAdmin: false,
			hasActiveSubscription: true,
			moduleCodes: ['MOD-001'],
			subModuleCodes: ['SUB-001'],
			allowedUrls: ['/ventas/facturas'],
		});

		await expect(guard.canActivate(createContext())).resolves.toBe(true);
	});

	it('rechaza con 403 cuando el módulo está deshabilitado para la empresa (sin suscripción)', async () => {
		reflector.getAllAndOverride.mockReturnValue(['MOD-001', '/ventas/facturas']);
		accessControlService.getUserCompanyAccess.mockResolvedValue({
			companyId: 2,
			isSuperAdmin: false,
			hasActiveSubscription: false,
			moduleCodes: [],
			subModuleCodes: [],
			allowedUrls: [],
		});

		await expect(guard.canActivate(createContext())).rejects.toThrow(ForbiddenException);
	});

	it('rechaza con 403 cuando el rol no tiene permiso para el módulo solicitado', async () => {
		reflector.getAllAndOverride.mockReturnValue(['MOD-002', '/compras']);
		accessControlService.getUserCompanyAccess.mockResolvedValue({
			companyId: 2,
			isSuperAdmin: false,
			hasActiveSubscription: true,
			moduleCodes: ['MOD-001'],
			subModuleCodes: ['SUB-001'],
			allowedUrls: ['/ventas/facturas'],
		});

		await expect(guard.canActivate(createContext())).rejects.toThrow(ForbiddenException);
	});
});
