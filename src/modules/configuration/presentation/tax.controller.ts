import { requireCompanyId } from 'src/common/http/company-context';
import {
	Body,
	Controller,
	Delete,
	Get,
	Param,
	ParseIntPipe,
	Patch,
	Post,
	Query,
	Req,
	UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CompanyAccessGuard } from 'src/auth/guards/company-access.guard';
import { SuperAdminGuard } from 'src/auth/guards/super-admin.guard';
import { TaxService } from '../application/tax.service';
import { CreateTaxDto, UpdateTaxDto } from '../application/dto/tax.dto';

@UseGuards(AuthGuard('jwt'), CompanyAccessGuard)
@Controller('taxes')
export class TaxController {
	constructor(private readonly taxService: TaxService) {}

	private resolveCompanyId(req: any, explicitId?: number): number {
		return requireCompanyId(req, explicitId);
	}

	@Get()
	list(
		@Query('companyId') companyIdQuery: string,
		@Query('active') activeQuery: string,
		@Req() req: any,
	) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		const onlyActive = activeQuery === 'true' || activeQuery === '1';
		return this.taxService.list(companyId, onlyActive);
	}

	@Get(':id')
	get(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
		const companyId = this.resolveCompanyId(req);
		return this.taxService.get(id, companyId);
	}

	@Post()
	create(@Body() dto: CreateTaxDto, @Req() req: any) {
		const companyId = this.resolveCompanyId(req);
		return this.taxService.create(companyId, dto, req.user?.user_id ?? req.user?.id);
	}

	@UseGuards(SuperAdminGuard)
	@Post(':id/replicate-all')
	replicateToAllCompanies(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
		const companyId = this.resolveCompanyId(req);
		return this.taxService.replicateToAllCompanies(id, companyId, req.user?.user_id ?? req.user?.id);
	}

	@Patch(':id')
	update(
		@Param('id', ParseIntPipe) id: number,
		@Body() dto: UpdateTaxDto,
		@Req() req: any,
	) {
		const companyId = this.resolveCompanyId(req);
		return this.taxService.update(id, companyId, dto, req.user?.user_id ?? req.user?.id);
	}

	@Patch(':id/toggle-status')
	toggleStatus(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
		const companyId = this.resolveCompanyId(req);
		return this.taxService.toggleStatus(id, companyId, req.user?.user_id ?? req.user?.id);
	}

	@Delete(':id')
	remove(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
		const companyId = this.resolveCompanyId(req);
		return this.taxService.remove(id, companyId, req.user?.user_id ?? req.user?.id);
	}
}
