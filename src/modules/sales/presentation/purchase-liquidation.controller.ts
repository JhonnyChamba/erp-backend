import { requireCompanyId } from 'src/common/http/company-context';
import { Body, Controller, Get, Param, ParseIntPipe, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { CompanyAccessGuard } from 'src/auth/guards/company-access.guard';
import { PermissionsGuard, RequireAccess } from 'src/auth/guards/permissions.guard';
import { PurchaseLiquidationService } from '../application/purchase-liquidation.service';
import { CreatePurchaseLiquidationDto } from '../application/dto/create-purchase-liquidation.dto';
import { ResendEmailDto } from '../application/dto/resend-email.dto';
import { SriDocumentLogService } from '../application/sri-document-log.service';
import { VoucherMailService } from 'src/modules/mail/voucher-mail.service';

@Controller('sales/purchase-liquidations')
@UseGuards(AuthGuard('jwt'), CompanyAccessGuard, PermissionsGuard)
@RequireAccess('MOD-001', 'MOD-002', '/compras/liquidaciones', '/ventas/liquidaciones', '/ventas', '/compras')
export class PurchaseLiquidationController {
	constructor(
		private readonly liquidationService: PurchaseLiquidationService,
		private readonly sriLogService: SriDocumentLogService,
		private readonly voucherMailService: VoucherMailService,
	) {}

	private resolveCompanyId(req: any, explicitId?: number): number {
		return requireCompanyId(req, explicitId);
	}

	@Throttle({ default: { limit: Number(process.env.THROTTLE_SRI_LIMIT || 20), ttl: Number(process.env.THROTTLE_SRI_TTL_MS || 60000) } })
	@Post()
	async create(@Req() req: any, @Body() dto: CreatePurchaseLiquidationDto) {
		const companyId = this.resolveCompanyId(req);
		const userId = Number(req.user?.user_id || req.user?.id || 0);
		const idempotencyKey = (dto as any).idempotency_key || req.headers?.['x-idempotency-key'];
		return this.liquidationService.create(companyId, userId, dto, idempotencyKey);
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

	@Throttle({ default: { limit: Number(process.env.THROTTLE_SRI_LIMIT || 20), ttl: Number(process.env.THROTTLE_SRI_TTL_MS || 60000) } })
	@Post(':id/send-sri')
	async sendSri(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
		const companyId = this.resolveCompanyId(req);
		return this.liquidationService.sendToSri(id, companyId);
	}

	@Throttle({ default: { limit: Number(process.env.THROTTLE_SRI_LIMIT || 20), ttl: Number(process.env.THROTTLE_SRI_TTL_MS || 60000) } })
	@Post(':id/check-sri')
	async checkSri(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
		const companyId = this.resolveCompanyId(req);
		return this.liquidationService.checkSriAuthorization(id, companyId);
	}

	@Get(':id/sri-log')
	sriLog(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
		const companyId = this.resolveCompanyId(req);
		return this.sriLogService.listForDocument(companyId, 'PURCHASE_LIQUIDATION', id);
	}

	@Throttle({ default: { limit: Number(process.env.THROTTLE_SRI_LIMIT || 20), ttl: Number(process.env.THROTTLE_SRI_TTL_MS || 60000) } })
	@Post(':id/resend-email')
	resendEmail(@Req() req: any, @Param('id', ParseIntPipe) id: number, @Body() body: ResendEmailDto) {
		const companyId = this.resolveCompanyId(req);
		return this.voucherMailService.resendManual('PURCHASE_LIQUIDATION', id, companyId, body?.email);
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
