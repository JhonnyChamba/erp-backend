import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { AccessControlService } from '../access-control.service';

/**
 * Aislamiento multiempresa. Debe ir DESPUÉS de AuthGuard('jwt').
 *
 * El id de empresa lo envía el cliente (header x-company-id, query o body `companyId` / `company_id`), por lo que no es
 * confiable por sí solo: se valida que el usuario realmente pertenezca a CADA empresa indicada. Si no envía
 * ninguna, se usa la empresa del token; si tampoco tiene (p. ej. superadmin o multiempresa en /companies),
 * solo se permite continuar sin `request.companyId` a esos perfiles globales. Nunca cae en la empresa 1.
 */
@Injectable()
export class CompanyAccessGuard implements CanActivate {
	constructor(private readonly accessControlService: AccessControlService) {}

	async canActivate(context: ExecutionContext): Promise<boolean> {
		const request = context.switchToHttp().getRequest();
		const user = request.user;
		if (!user) throw new ForbiddenException('Usuario no autenticado');

		// Se validan también las variantes snake_case: varios DTO aceptan `company_id` además de `companyId`.
		const provided = [
			request.headers?.['x-company-id'],
			request.query?.companyId,
			request.query?.company_id,
			request.body?.companyId,
			request.body?.company_id,
		]
			.filter((v) => v !== undefined && v !== null && v !== '')
			.map((v) => Number(Array.isArray(v) ? v[0] : v));

		if (provided.length > 0) {
			for (const companyId of new Set(provided)) {
				if (!Number.isInteger(companyId) || companyId <= 0) {
					throw new ForbiddenException('Empresa no válida');
				}
				if (!(await this.accessControlService.canAccessCompany(user, companyId))) {
					throw new ForbiddenException('No tienes acceso a la empresa indicada');
				}
			}
			request.companyId = provided[0];
			return true;
		}

		const tokenCompanyId = Number(user.company_id || user.companyId || 0);
		if (Number.isInteger(tokenCompanyId) && tokenCompanyId > 0) {
			if (!(await this.accessControlService.canAccessCompany(user, tokenCompanyId))) {
				throw new ForbiddenException('No tienes acceso a la empresa indicada');
			}
			request.companyId = tokenCompanyId;
			return true;
		}

		// Usuarios globales sin empresa asignada (superadmin/developer o multiempresa antes de elegir empresa en /companies)
		if ((await this.accessControlService.isSuperAdmin(user)) || Boolean(user.multi_company)) {
			request.companyId = undefined;
			return true;
		}

		throw new ForbiddenException('Usuario sin empresa asignada');
	}
}
