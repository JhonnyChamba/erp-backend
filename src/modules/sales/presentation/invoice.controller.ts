import { requireCompanyId } from 'src/common/http/company-context';
import { CompanyAccessGuard } from 'src/auth/guards/company-access.guard';
import { PermissionsGuard, RequireAccess } from 'src/auth/guards/permissions.guard';
import { Controller, Get, Post, Body, Param, Patch, Query, Req, UseGuards, HttpCode, HttpStatus } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Throttle } from '@nestjs/throttler';
import { InvoiceService } from '../application/invoice.service';
import { CreateInvoiceDto } from '../application/dto/create-invoice.dto';
import { ResendEmailDto } from '../application/dto/resend-email.dto';
import { SriDocumentLogService } from '../application/sri-document-log.service';
import { VoucherMailService } from 'src/modules/mail/voucher-mail.service';

@UseGuards(AuthGuard('jwt'), CompanyAccessGuard, PermissionsGuard)
@RequireAccess('MOD-001', '/ventas/facturas', '/ventas')
@Controller('sales/invoices')
export class InvoiceController {
	constructor(
		private readonly invoiceService: InvoiceService,
		private readonly sriLogService: SriDocumentLogService,
		private readonly voucherMailService: VoucherMailService,
	) {}

	private resolveCompanyId(req: any, explicitId?: number): number {
		return requireCompanyId(req, explicitId);
	}

	@Throttle({ default: { limit: Number(process.env.THROTTLE_SRI_LIMIT || 20), ttl: Number(process.env.THROTTLE_SRI_TTL_MS || 60000) } })
	@Post()
	create(@Body() dto: CreateInvoiceDto, @Req() req: any) {
		const companyId = this.resolveCompanyId(req, dto.companyId);
		const idempotencyKey = (dto as any).idempotency_key || req.headers?.['x-idempotency-key'];
		return this.invoiceService.create(dto, companyId, req.user?.user_id, idempotencyKey);
	}

	@Throttle({ default: { limit: Number(process.env.THROTTLE_SRI_LIMIT || 20), ttl: Number(process.env.THROTTLE_SRI_TTL_MS || 60000) } })
	@Post('emit')
	@HttpCode(HttpStatus.OK)
	emit(@Body() dto: CreateInvoiceDto, @Req() req: any) {
		const companyId = this.resolveCompanyId(req, dto.companyId);
		const idempotencyKey = (dto as any).idempotency_key || req.headers?.['x-idempotency-key'];
		return this.invoiceService.emit(dto, companyId, req.user?.user_id, idempotencyKey);
	}

	@Get()
	findAll(@Query('companyId') companyIdQuery: string, @Query('branchId') branchIdQuery: string, @Req() req: any) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		const branchId = Number(branchIdQuery);
		return this.invoiceService.findAll(companyId, Number.isInteger(branchId) && branchId > 0 ? branchId : undefined);
	}

	@Get(':id')
	findOne(@Param('id') id: number, @Query('companyId') companyIdQuery: string, @Req() req: any) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		return this.invoiceService.findOne(Number(id), companyId);
	}

	@Patch(':id/cancel')
	cancel(@Param('id') id: number, @Query('companyId') companyIdQuery: string, @Req() req: any) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		return this.invoiceService.cancel(Number(id), companyId);
	}

	@Post(':id/sign')
	sign(@Param('id') id: number, @Query('companyId') companyIdQuery: string, @Req() req: any) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		return this.invoiceService.sign(Number(id), companyId);
	}

	@Throttle({ default: { limit: Number(process.env.THROTTLE_SRI_LIMIT || 20), ttl: Number(process.env.THROTTLE_SRI_TTL_MS || 60000) } })
	@Post(':id/send-sri')
	sendToSri(@Param('id') id: number, @Query('companyId') companyIdQuery: string, @Req() req: any) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		return this.invoiceService.sendToSri(Number(id), companyId);
	}

	@Throttle({ default: { limit: Number(process.env.THROTTLE_SRI_LIMIT || 20), ttl: Number(process.env.THROTTLE_SRI_TTL_MS || 60000) } })
	@Post(':id/check-sri')
	checkSri(@Param('id') id: number, @Query('companyId') companyIdQuery: string, @Req() req: any) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		return this.invoiceService.checkSriAuthorization(Number(id), companyId);
	}

	@Get(':id/sri-log')
	sriLog(@Param('id') id: number, @Query('companyId') companyIdQuery: string, @Req() req: any) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		return this.sriLogService.listForDocument(companyId, 'INVOICE', Number(id));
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
		return this.voucherMailService.resendManual('INVOICE', Number(id), companyId, body?.email);
	}

	@Get(':id/xml')
	xml(@Param('id') id: number, @Query('companyId') companyIdQuery: string, @Req() req: any) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		return this.invoiceService.getSignedXml(Number(id), companyId);
	}
}

