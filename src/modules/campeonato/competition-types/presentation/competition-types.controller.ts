import { requireCompanyId } from 'src/common/http/company-context';
import { Controller, Get, Post, Put, Patch, Delete, Body, Param, Query, UseGuards, Req } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { SuperAdminGuard } from 'src/auth/guards/super-admin.guard';
import { CompanyAccessGuard } from 'src/auth/guards/company-access.guard';
import { PermissionsGuard, RequireAccess } from 'src/auth/guards/permissions.guard';
import { CompetitionTypesService } from '../application/competition-types.service';
import { CreateCompetitionTypeDto, UpdateCompetitionTypeDto } from '../application/dto/competition-type.dto';

@UseGuards(AuthGuard('jwt'), CompanyAccessGuard, PermissionsGuard)
@RequireAccess('MOD-010', '/campeonato')
@Controller('campeonato/competition-types')
export class CompetitionTypesController {
  constructor(private readonly service: CompetitionTypesService) {}

  private resolveCompanyId(req: any): number {
    return requireCompanyId(req);
  }

  @Get()
  list(@Req() req: any, @Query() query: any) {
    return this.service.list(this.resolveCompanyId(req), query);
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.service.get(id);
  }

  @Post()
  @UseGuards(SuperAdminGuard)
  create(@Body() dto: CreateCompetitionTypeDto, @Req() req: any) {
    return this.service.create(dto, req.user, this.resolveCompanyId(req));
  }

  @Put(':id')
  @UseGuards(SuperAdminGuard)
  update(@Param('id') id: string, @Body() dto: UpdateCompetitionTypeDto, @Req() req: any) {
    return this.service.update(id, dto, req.user);
  }

  @Patch(':id')
  @UseGuards(SuperAdminGuard)
  updatePatch(@Param('id') id: string, @Body() dto: UpdateCompetitionTypeDto, @Req() req: any) {
    return this.service.update(id, dto, req.user);
  }

  @Delete(':id')
  @UseGuards(SuperAdminGuard)
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }
}
