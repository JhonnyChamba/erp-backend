import { requireCompanyId } from 'src/common/http/company-context';
import { CompanyAccessGuard } from 'src/auth/guards/company-access.guard';
import { Controller, Get, Post, Body, Param, Patch, Query, Req, UseGuards, HttpCode, HttpStatus } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { InvoiceService } from '../application/invoice.service';
import { CreateInvoiceDto } from '../application/dto/create-invoice.dto';

@UseGuards(AuthGuard('jwt'), CompanyAccessGuard)
@Controller('sales/invoices')
export class InvoiceController {
	constructor(private readonly invoiceService: InvoiceService) {}

	private resolveCompanyId(req: any, explicitId?: number): number {
		return requireCompanyId(req, explicitId);
	}

	@Post()
	create(@Body() dto: CreateInvoiceDto, @Req() req: any) {
		const companyId = this.resolveCompanyId(req, dto.companyId);
		return this.invoiceService.create(dto, companyId, req.user?.user_id);
	}

	@Post('emit')
	@HttpCode(HttpStatus.OK)
	emit(@Body() dto: CreateInvoiceDto, @Req() req: any) {
		const companyId = this.resolveCompanyId(req, dto.companyId);
		return this.invoiceService.emit(dto, companyId, req.user?.user_id);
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

	@Post(':id/send-sri')
	sendToSri(@Param('id') id: number, @Query('companyId') companyIdQuery: string, @Req() req: any) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		return this.invoiceService.sendToSri(Number(id), companyId);
	}

	@Post(':id/check-sri')
	checkSri(@Param('id') id: number, @Query('companyId') companyIdQuery: string, @Req() req: any) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		return this.invoiceService.checkSriAuthorization(Number(id), companyId);
	}

	@Get(':id/xml')
	xml(@Param('id') id: number, @Query('companyId') companyIdQuery: string, @Req() req: any) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		return this.invoiceService.getSignedXml(Number(id), companyId);
	}
}

