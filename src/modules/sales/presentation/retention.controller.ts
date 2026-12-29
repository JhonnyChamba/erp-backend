import { requireCompanyId } from 'src/common/http/company-context';
import { Controller, Get, Post, Body, Param, Query, Req, UseGuards, Res } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { CompanyAccessGuard } from 'src/auth/guards/company-access.guard';
import { PermissionsGuard, RequireAccess } from 'src/auth/guards/permissions.guard';
import { RetentionService } from '../application/retention.service';
import { CreateRetentionDto } from '../application/dto/create-retention.dto';
import { ResendEmailDto } from '../application/dto/resend-email.dto';
import { SriDocumentLogService } from '../application/sri-document-log.service';
import { VoucherMailService } from 'src/modules/mail/voucher-mail.service';

@UseGuards(AuthGuard('jwt'), CompanyAccessGuard, PermissionsGuard)
@RequireAccess('MOD-001', 'MOD-002', '/compras/retenciones', '/ventas/retenciones', '/ventas', '/compras')
@Controller('sales/retentions')
export class RetentionController {
	constructor(
		private readonly retentionService: RetentionService,
		private readonly sriLogService: SriDocumentLogService,
		private readonly voucherMailService: VoucherMailService,
	) {}

	private resolveCompanyId(req: any, explicitId?: number): number {
		return requireCompanyId(req, explicitId);
	}

	@Throttle({ default: { limit: Number(process.env.THROTTLE_SRI_LIMIT || 20), ttl: Number(process.env.THROTTLE_SRI_TTL_MS || 60000) } })
	@Post()
	create(@Body() dto: CreateRetentionDto, @Req() req: any) {
		const companyId = this.resolveCompanyId(req);
		const idempotencyKey = (dto as any).idempotency_key || req.headers?.['x-idempotency-key'];
		return this.retentionService.create(dto, companyId, req.user?.user_id, idempotencyKey);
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

	@Throttle({ default: { limit: Number(process.env.THROTTLE_SRI_LIMIT || 20), ttl: Number(process.env.THROTTLE_SRI_TTL_MS || 60000) } })
	@Post(':id/send-sri')
	sendToSri(@Param('id') id: number, @Query('companyId') companyIdQuery: string, @Req() req: any) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		return this.retentionService.sendToSri(Number(id), companyId);
	}

	@Throttle({ default: { limit: Number(process.env.THROTTLE_SRI_LIMIT || 20), ttl: Number(process.env.THROTTLE_SRI_TTL_MS || 60000) } })
	@Post(':id/check-sri')
	checkSri(@Param('id') id: number, @Query('companyId') companyIdQuery: string, @Req() req: any) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		return this.retentionService.checkSriAuthorization(Number(id), companyId);
	}

	@Get(':id/sri-log')
	sriLog(@Param('id') id: number, @Query('companyId') companyIdQuery: string, @Req() req: any) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		return this.sriLogService.listForDocument(companyId, 'RETENTION', Number(id));
	}

	@Throttle({ default: { limit: Number(process.env.THROTTLE_SRI_LIMIT || 20), ttl: Number(process.env.THROTTLE_SRI_TTL_MS || 60000) } })
	@Post(':id/resend-email')
	resendEmail(
		@Param('id') id: number,
		@Body() body: ResendEmailDto,
		@Query('companyId') companyIdQuery: string,
		@Req() req: any,
	) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		return this.voucherMailService.resendManual('RETENTION', Number(id), companyId, body?.email);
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
