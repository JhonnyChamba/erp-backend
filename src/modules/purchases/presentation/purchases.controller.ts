import { requireCompanyId } from 'src/common/http/company-context';
import {
	Controller,
	Get,
	Post,
	Patch,
	Body,
	Param,
	Query,
	Req,
	UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CompanyAccessGuard } from 'src/auth/guards/company-access.guard';
import { PermissionsGuard, RequireAccess } from 'src/auth/guards/permissions.guard';
import { PurchasesService } from '../application/purchases.service';
import { CreatePurchaseDto } from '../application/dto/create-purchase.dto';

@UseGuards(AuthGuard('jwt'), CompanyAccessGuard, PermissionsGuard)
@RequireAccess('MOD-002', '/compras')
@Controller('purchases')
export class PurchasesController {
	constructor(private readonly purchasesService: PurchasesService) {}

	private resolveCompanyId(req: any, explicitId?: number): number {
		return requireCompanyId(req, explicitId);
	}

	@Post()
	create(@Body() dto: CreatePurchaseDto, @Req() req: any) {
		// La empresa sale siempre de la validada por CompanyAccessGuard; la del body no decide nada.
		const companyId = Number(req.companyId);
		return this.purchasesService.createPurchase(companyId, dto, req.user?.user_id);
	}

	@Get()
	findAll(
		@Query('companyId') companyIdQuery: string,
		@Query('warehouseId') warehouseIdQuery: string,
		@Query('status') statusQuery: string,
		@Query('q') qQuery: string,
		@Req() req: any,
	) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		return this.purchasesService.listPurchases(companyId, {
			warehouseId: warehouseIdQuery ? Number(warehouseIdQuery) : undefined,
			status: statusQuery,
			q: qQuery,
		});
	}

	@Get(':id')
	findOne(@Param('id') id: number, @Query('companyId') companyIdQuery: string, @Req() req: any) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		return this.purchasesService.getPurchaseById(Number(id), companyId);
	}

	@Patch(':id/cancel')
	cancelPatch(@Param('id') id: number, @Query('companyId') companyIdQuery: string, @Req() req: any) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		return this.purchasesService.cancelPurchase(Number(id), companyId, req.user?.user_id);
	}

	@Post(':id/cancel')
	cancelPost(@Param('id') id: number, @Query('companyId') companyIdQuery: string, @Req() req: any) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		return this.purchasesService.cancelPurchase(Number(id), companyId, req.user?.user_id);
	}
}

