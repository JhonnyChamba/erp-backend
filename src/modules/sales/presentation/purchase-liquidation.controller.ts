import { Body, Controller, Get, Param, ParseIntPipe, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { Response } from 'express';
import { CompanyAccessGuard } from 'src/auth/guards/company-access.guard';
import { PurchaseLiquidationService } from '../application/purchase-liquidation.service';
import { CreatePurchaseLiquidationDto } from '../application/dto/create-purchase-liquidation.dto';

@Controller('sales/purchase-liquidations')
@UseGuards(AuthGuard('jwt'), CompanyAccessGuard)
export class PurchaseLiquidationController {
	constructor(private readonly liquidationService: PurchaseLiquidationService) {}

	private resolveCompanyId(req: any, explicitId?: number): number {
		const headerVal = req?.headers?.['x-company-id'];
		const candidate = explicitId || Number(headerVal) || Number(req?.companyId) || Number(req?.user?.company_id) || 1;
		return !Number.isNaN(candidate) && candidate > 0 ? candidate : 1;
	}

	@Post()
	async create(@Req() req: any, @Body() dto: CreatePurchaseLiquidationDto) {
		const companyId = this.resolveCompanyId(req);
		const userId = Number(req.user?.user_id || req.user?.id || 0);
		return this.liquidationService.create(companyId, userId, dto);
	}

	@Get()
	async list(
		@Req() req: any,
		@Query('companyId') companyIdQuery?: string,
		@Query('branchId') branchId?: string,
		@Query('search') search?: string,
	) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		return this.liquidationService.list(companyId, {
			branchId: branchId ? Number(branchId) : undefined,
			search,
		});
	}

	@Get('next-sequential')
	async getNextSequential(
		@Req() req: any,
		@Query('branchId') branchId?: string,
		@Query('emissionPoint') emissionPoint?: string,
	) {
		const companyId = this.resolveCompanyId(req);
		return this.liquidationService.getNextSequentialPreview(
			companyId,
			branchId ? Number(branchId) : undefined,
			emissionPoint || '001',
		);
	}

	@Get(':id')
	async findOne(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
		const companyId = this.resolveCompanyId(req);
		return this.liquidationService.findById(id, companyId);
	}

	@Post(':id/send-sri')
	async sendSri(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
		const companyId = this.resolveCompanyId(req);
		return this.liquidationService.sendToSri(id, companyId);
	}

	@Post(':id/check-sri')
	async checkSri(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
		const companyId = this.resolveCompanyId(req);
		return this.liquidationService.checkSriAuthorization(id, companyId);
	}

	@Get(':id/xml')
	async downloadXml(@Req() req: any, @Param('id', ParseIntPipe) id: number, @Res() res: Response) {
		const companyId = this.resolveCompanyId(req);
		const { file_name, xml } = await this.liquidationService.getSignedXml(id, companyId);
		res.setHeader('Content-Type', 'application/xml; charset=utf-8');
		res.setHeader('Content-Disposition', `attachment; filename="${file_name}"`);
		return res.send(xml);
	}

	@Post(':id/cancel')
	async cancel(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
		const companyId = this.resolveCompanyId(req);
		return this.liquidationService.cancel(id, companyId);
	}
}
