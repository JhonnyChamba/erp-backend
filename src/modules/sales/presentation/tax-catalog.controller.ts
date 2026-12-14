import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CompanyAccessGuard } from 'src/auth/guards/company-access.guard';
import { SuperAdminGuard } from 'src/auth/guards/super-admin.guard';
import { CreateTaxCatalogDto, UpdateTaxCatalogDto } from '../application/dto/tax-catalog.dto';
import { TaxCatalogService } from '../application/tax-catalog.service';

@Controller('tax-catalog')
export class TaxCatalogController {
	constructor(private readonly service: TaxCatalogService) {}

	@UseGuards(AuthGuard('jwt'), CompanyAccessGuard)
	@Get()
	list(@Req() req: any, @Query('includeDisabled') includeDisabled?: string) {
		return this.service.list(req.companyId, includeDisabled === 'true');
	}

	@UseGuards(AuthGuard('jwt'), SuperAdminGuard)
	@Post()
	create(@Body() dto: CreateTaxCatalogDto, @Req() req: any) {
		return this.service.create(dto, req.user?.user_id ?? req.user?.id);
	}

	@UseGuards(AuthGuard('jwt'), SuperAdminGuard)
	@Patch(':id')
	update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateTaxCatalogDto, @Req() req: any) {
		return this.service.update(id, dto, req.user?.user_id ?? req.user?.id);
	}

	@UseGuards(AuthGuard('jwt'), SuperAdminGuard)
	@Patch(':id/toggle-status')
	toggleStatus(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
		return this.service.toggleStatus(id, req.user?.user_id ?? req.user?.id);
	}

	@UseGuards(AuthGuard('jwt'), SuperAdminGuard)
	@Delete(':id')
	remove(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
		return this.service.remove(id, req.user?.user_id ?? req.user?.id);
	}
}
