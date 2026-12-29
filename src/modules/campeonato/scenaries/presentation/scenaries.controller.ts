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
import { ScenariesService } from '../application/scenaries.service';
import { CreateScenaryDto, UpdateScenaryDto } from '../application/dto/scenary.dto';

@UseGuards(AuthGuard('jwt'), CompanyAccessGuard, PermissionsGuard)
@RequireAccess('MOD-010', '/campeonato')
@Controller('campeonato/scenaries')
export class ScenariesController {
  constructor(private readonly service: ScenariesService) {}

  private resolveCompanyId(req: any): number {
    return requireCompanyId(req);
  }

  @Get()
  list(@Query() query: any, @Req() req: any) {
    return this.service.list(this.resolveCompanyId(req), query);
  }

  @Get(':id')
  get(@Param('id') id: string, @Req() req: any) {
    return this.service.get(id, this.resolveCompanyId(req));
  }

  @Post()
  create(@Body() dto: CreateScenaryDto, @Req() req: any) {
    return this.service.create(dto, req.user, this.resolveCompanyId(req));
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateScenaryDto, @Req() req: any) {
    return this.service.update(id, dto, req.user, this.resolveCompanyId(req));
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: any) {
    return this.service.remove(id, this.resolveCompanyId(req));
  }
}
