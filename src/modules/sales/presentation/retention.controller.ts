import { Controller, Get, Post, Body, Param, Query, Req, UseGuards, Res } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { Response } from 'express';
import { CompanyAccessGuard } from 'src/auth/guards/company-access.guard';
import { RetentionService } from '../application/retention.service';
import { CreateRetentionDto } from '../application/dto/create-retention.dto';

@UseGuards(AuthGuard('jwt'), CompanyAccessGuard)
@Controller('sales/retentions')
export class RetentionController {
	constructor(private readonly retentionService: RetentionService) {}

	private resolveCompanyId(req: any, explicitId?: number): number {
		const headerVal = req?.headers?.['x-company-id'];
		const candidate = explicitId || Number(headerVal) || Number(req?.companyId) || Number(req?.user?.company_id) || 1;
		return !Number.isNaN(candidate) && candidate > 0 ? candidate : 1;
	}

	@Post()
	create(@Body() dto: CreateRetentionDto, @Req() req: any) {
		const companyId = this.resolveCompanyId(req);
		return this.retentionService.create(dto, companyId, req.user?.user_id);
	}

	@Get()
	findAll(
		@Query('companyId') companyIdQuery: string,
		@Query('branchId') branchIdQuery: string,
		@Query('purchaseId') purchaseIdQuery: string,
		@Query('search') search: string,
		@Req() req: any,
	) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		const branchId = Number(branchIdQuery);
		const purchaseId = Number(purchaseIdQuery);

		return this.retentionService.list(companyId, {
			branchId: Number.isInteger(branchId) && branchId > 0 ? branchId : undefined,
			purchaseId: Number.isInteger(purchaseId) && purchaseId > 0 ? purchaseId : undefined,
			search,
		});
	}

	@Get('next-sequential')
	getNextSequential(
		@Query('branchId') branchIdQuery: string,
		@Query('emissionPoint') emissionPointQuery: string,
		@Query('companyId') companyIdQuery: string,
		@Req() req: any,
	) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		const branchId = Number(branchIdQuery) || 1;
		const emissionPoint = emissionPointQuery || '001';
		return this.retentionService.getNextSequentialPreview(companyId, branchId, emissionPoint);
	}

	@Get(':id')
	findOne(@Param('id') id: number, @Query('companyId') companyIdQuery: string, @Req() req: any) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		return this.retentionService.findById(Number(id), companyId);
	}

	@Post(':id/send-sri')
	sendToSri(@Param('id') id: number, @Query('companyId') companyIdQuery: string, @Req() req: any) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		return this.retentionService.sendToSri(Number(id), companyId);
	}

	@Post(':id/check-sri')
	checkSri(@Param('id') id: number, @Query('companyId') companyIdQuery: string, @Req() req: any) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		return this.retentionService.checkSriAuthorization(Number(id), companyId);
	}

	@Get(':id/xml')
	async downloadXml(
		@Param('id') id: number,
		@Query('companyId') companyIdQuery: string,
		@Req() req: any,
		@Res() res: Response,
	) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		const { file_name, xml } = await this.retentionService.getSignedXml(Number(id), companyId);
		res.setHeader('Content-Type', 'application/xml');
		res.setHeader('Content-Disposition', `attachment; filename="${file_name}"`);
		return res.send(xml);
	}

	@Post(':id/cancel')
	cancel(@Param('id') id: number, @Query('companyId') companyIdQuery: string, @Req() req: any) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		return this.retentionService.cancel(Number(id), companyId);
	}
}
