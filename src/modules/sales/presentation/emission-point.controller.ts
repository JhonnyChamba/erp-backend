import { requireCompanyId } from 'src/common/http/company-context';
import {
	Controller,
	Get,
	Post,
	Patch,
	Delete,
	Body,
	Param,
	Query,
	Req,
	UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CompanyAccessGuard } from 'src/auth/guards/company-access.guard';
import { PermissionsGuard, RequireAccess } from 'src/auth/guards/permissions.guard';
import { EmissionPointService } from '../application/emission-point.service';
import { CreateEmissionPointDto, UpdateEmissionPointDto, UpdateSequenceDto } from '../application/dto/emission-point.dto';

@UseGuards(AuthGuard('jwt'), CompanyAccessGuard, PermissionsGuard)
@RequireAccess('MOD-001', '/ventas/puntos-emision', '/ventas/facturas', '/ventas/notas-credito', '/ventas')
@Controller('sales/emission-points')
export class EmissionPointController {
	constructor(private readonly emissionPointService: EmissionPointService) {}

	private resolveCompanyId(req: any, explicitId?: number): number {
		return requireCompanyId(req, explicitId);
	}

	@Get()
	findAll(@Query('branchId') branchIdQuery: string, @Query('companyId') companyIdQuery: string, @Req() req: any) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		const branchId = branchIdQuery ? Number(branchIdQuery) : undefined;
		return this.emissionPointService.listEmissionPoints(companyId, branchId);
	}

	@Get('next-sequential')
	getNextSequential(
		@Query('branchId') branchIdQuery: string,
		@Query('emissionPointId') emissionPointIdQuery: string,
		@Query('serie') serieQuery: string,
		@Query('documentType') documentTypeQuery: string,
		@Query('companyId') companyIdQuery: string,
		@Req() req: any,
	) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		const branchId = Number(branchIdQuery);
		const emissionPointId = emissionPointIdQuery ? Number(emissionPointIdQuery) : undefined;
		const documentType = documentTypeQuery || 'FACTURAS';
		return this.emissionPointService.getNextSequential(companyId, branchId, emissionPointId, serieQuery, documentType);
	}

	@Get(':id')
	findOne(@Param('id') id: number, @Query('companyId') companyIdQuery: string, @Req() req: any) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		return this.emissionPointService.getEmissionPointById(Number(id), companyId);
	}

	@Post()
	create(@Body() dto: CreateEmissionPointDto, @Query('companyId') companyIdQuery: string, @Req() req: any) {
		// La empresa sale de la validada por CompanyAccessGuard (query o activa); la del body no decide nada.
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		return this.emissionPointService.createEmissionPoint(companyId, dto, req.user?.user_id);
	}

	@Patch(':id')
	update(@Param('id') id: number, @Body() dto: UpdateEmissionPointDto, @Query('companyId') companyIdQuery: string, @Req() req: any) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		return this.emissionPointService.updateEmissionPoint(Number(id), companyId, dto);
	}

	@Delete(':id')
	delete(@Param('id') id: number, @Query('companyId') companyIdQuery: string, @Req() req: any) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		return this.emissionPointService.deleteEmissionPoint(Number(id), companyId);
	}

	@Patch('sequences/:sequenceId')
	updateSequence(@Param('sequenceId') sequenceId: number, @Body() dto: UpdateSequenceDto, @Query('companyId') companyIdQuery: string, @Req() req: any) {
		const companyId = this.resolveCompanyId(req, companyIdQuery ? Number(companyIdQuery) : undefined);
		return this.emissionPointService.updateSequenceCorrelative(Number(sequenceId), companyId, dto);
	}
}
