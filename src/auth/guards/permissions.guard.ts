import {
	CanActivate,
	ExecutionContext,
	ForbiddenException,
	Injectable,
	SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AccessControlService } from '../access-control.service';

export const REQUIRE_ACCESS_KEY = 'require_access_codes';

/**
 * Decorador para proteger endpoints validando únicamente por el código único
 * de Módulo (ej. 'MOD-001') o Submódulo (ej. 'SUB-001').
 */
export const RequireAccess = (...codes: string[]) => SetMetadata(REQUIRE_ACCESS_KEY, codes);

@Injectable()
export class PermissionsGuard implements CanActivate {
	constructor(
		private readonly reflector: Reflector,
		private readonly accessControlService: AccessControlService,
	) {}

	async canActivate(context: ExecutionContext): Promise<boolean> {
		const requiredCodes = this.reflector.getAllAndOverride<string[]>(REQUIRE_ACCESS_KEY, [
			context.getHandler(),
			context.getClass(),
		]);

		if (!requiredCodes || requiredCodes.length === 0) {
			return true;
		}

		const request = context.switchToHttp().getRequest();
		const user = request.user;
		if (!user) {
			throw new ForbiddenException('Usuario no autenticado');
		}

		if (await this.accessControlService.isSuperAdmin(user)) {
			return true;
		}

		const companyId = Number(
			request.companyId ||
				request.headers?.['x-company-id'] ||
				request.query?.companyId ||
				request.query?.company_id ||
				request.body?.companyId ||
				request.body?.company_id ||
				user.company_id ||
				0,
		);

		if (!Number.isInteger(companyId) || companyId <= 0) {
			throw new ForbiddenException('Empresa no válida o no especificada');
		}

		const access = await this.accessControlService.getUserCompanyAccess(user, companyId);
		if (access.isSuperAdmin) {
			return true;
		}
		if (!access.hasActiveSubscription) {
			throw new ForbiddenException('La empresa no cuenta con una suscripción activa.');
		}

		const allowedCodes = new Set<string>([
			...(access.moduleCodes || []).map((c) => c.toUpperCase()),
			...(access.subModuleCodes || []).map((c) => c.toUpperCase()),
		]);
		const allowedUrls = (access.allowedUrls || []).map((u) => (u || '').trim().toLowerCase()).filter(Boolean);

		const matchesRequirement = (requirement: string): boolean => {
			const trimmed = requirement.trim();
			if (!trimmed) return false;
			if (!trimmed.startsWith('/')) {
				return allowedCodes.has(trimmed.toUpperCase());
			}
			const reqLower = trimmed.toLowerCase();
			const reqBase = reqLower.split('?')[0];
			return allowedUrls.some((url) => {
				const urlBase = url.split('?')[0];
				if (reqLower.includes('?')) {
					return url === reqLower || url.startsWith(`${reqLower}&`) || url === reqBase;
				}
				return urlBase === reqBase || urlBase.startsWith(`${reqBase}/`);
			});
		};

		const hasPermission = requiredCodes.some(matchesRequirement);
		if (!hasPermission) {
			throw new ForbiddenException(
				`No tienes permisos en esta empresa para acceder al recurso (${requiredCodes.join(', ')})`,
			);
		}

		return true;
	}
}

