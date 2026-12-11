import { ForbiddenException } from '@nestjs/common';

/**
 * Resuelve el companyId validado por CompanyAccessGuard sin caer nunca en una empresa por defecto (|| 1).
 * Lanza 403 si no hay una empresa válida asociada a la petición.
 */
export function requireCompanyId(req: any, explicitId?: number): number {
	const headerVal = req?.headers?.['x-company-id'];
	const candidate =
		explicitId ||
		Number(Array.isArray(headerVal) ? headerVal[0] : headerVal) ||
		Number(req?.companyId) ||
		Number(req?.user?.company_id) ||
		Number(req?.user?.companyId);

	if (!Number.isInteger(candidate) || candidate <= 0) {
		throw new ForbiddenException('Debe especificar una empresa válida para esta operación.');
	}
	return candidate;
}
