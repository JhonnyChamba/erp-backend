import { requireCompanyId } from 'src/common/http/company-context';
import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CompanyAccessGuard } from 'src/auth/guards/company-access.guard';
import { PermissionsGuard, RequireAccess } from 'src/auth/guards/permissions.guard';
import { MatchesService } from '../application/matches.service';
import { CreateMatchDto, GenerateFixtureDto, UpdateMatchDto } from '../application/dto/match.dto';

@UseGuards(AuthGuard('jwt'), CompanyAccessGuard, PermissionsGuard)
@RequireAccess('MOD-010', '/campeonato')
@Controller('campeonato/matches')
export class MatchesController {
  constructor(private readonly service: MatchesService) {}

  private resolveCompanyId(req: any): number {
    return requireCompanyId(req);
  }

  @Get()
  list(@Query() query: any, @Req() req: any) {
    return this.service.list(this.resolveCompanyId(req), query);
  }

  @Get('fixture-options')
  getFixtureOptions(@Req() req: any) {
    return this.service.getFixtureOptions(this.resolveCompanyId(req));
  }

  @Get('standings')
  getStandings(@Query() query: any, @Req() req: any) {
    return this.service.getStandings(this.resolveCompanyId(req), query);
  }

  @Post('generate-fixture')
  generateFixture(@Body() dto: GenerateFixtureDto, @Req() req: any) {
    return this.service.generateFixture(this.resolveCompanyId(req), dto, req.user);
  }

  @Get(':id')
  get(@Param('id') id: string, @Req() req: any) {
    return this.service.get(id, this.resolveCompanyId(req));
  }

  @Post()
  create(@Body() dto: CreateMatchDto, @Req() req: any) {
    return this.service.create(dto, req.user, this.resolveCompanyId(req));
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateMatchDto, @Req() req: any) {
    return this.service.update(id, dto, req.user, this.resolveCompanyId(req));
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: any) {
    return this.service.remove(id, this.resolveCompanyId(req));
  }
}
