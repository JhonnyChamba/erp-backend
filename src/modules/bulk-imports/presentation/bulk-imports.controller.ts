import { Controller, Get, Headers, Param, ParseIntPipe, Query, Req, Res, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { Response } from 'express';
import { CompanyAccessGuard } from 'src/auth/guards/company-access.guard';
import { PermissionsGuard, RequireAccess } from 'src/auth/guards/permissions.guard';
import { requireCompanyId } from 'src/common/http/company-context';
import { BulkImportsService } from '../application/bulk-imports.service';

@UseGuards(AuthGuard('jwt'), CompanyAccessGuard, PermissionsGuard)
@RequireAccess('MOD-003', '/inventario', 'MOD-004', '/contactos')
@Controller('bulk-imports')
export class BulkImportsController {
	constructor(private readonly bulkImportsService: BulkImportsService) {}

	private resolveCompanyId(queryCompanyId?: string, headerCompanyId?: string, req?: any): number {
		const explicit = Number(queryCompanyId || headerCompanyId || 0) || undefined;
		return requireCompanyId(req, explicit);
	}

	@Get()
	list(
		@Query('companyId') queryCompanyId: string,
		@Query('module') module: string,
		@Query('entityType') entityType: string,
		@Query('page') page: string,
		@Query('limit') limit: string,
		@Headers('x-company-id') headerCompanyId: string,
		@Req() req: any,
	) {
		const companyId = this.resolveCompanyId(queryCompanyId, headerCompanyId, req);
		return this.bulkImportsService.listByCompany({
			companyId,
			module,
			entityType,
			page: Number(page || 1),
			limit: Number(limit || 20),
		});
	}

	@Get(':id/download')
	async download(
		@Param('id', ParseIntPipe) id: number,
		@Query('companyId') queryCompanyId: string,
		@Headers('x-company-id') headerCompanyId: string,
		@Req() req: any,
		@Res() res: Response,
	) {
		const companyId = this.resolveCompanyId(queryCompanyId, headerCompanyId, req);
		const file = await this.bulkImportsService.downloadFile(id, companyId);
		const fallbackName = file.fileName.replace(/["\\\r\n]/g, '_');

		res.setHeader('Content-Type', file.mimeType || 'application/octet-stream');
		res.setHeader(
			'Content-Disposition',
			`attachment; filename="${fallbackName}"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
		);
		res.setHeader('Content-Length', String(file.fileContent.length));
		res.send(file.fileContent);
	}
}
