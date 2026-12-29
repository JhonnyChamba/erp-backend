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
import { RefereesService } from '../application/referees.service';
import { CreateRefereeDto, UpdateRefereeDto } from '../application/dto/referee.dto';

@UseGuards(AuthGuard('jwt'), CompanyAccessGuard, PermissionsGuard)
@RequireAccess('MOD-010', '/campeonato')
@Controller('campeonato/referees')
export class RefereesController {
  constructor(private readonly service: RefereesService) {}

  private resolveCompanyId(req: any): number {
    return requireCompanyId(req);
  }

  @Get('find-global/:identification')
  findGlobal(@Param('identification') identification: string, @Req() req: any) {
    return this.service.findGlobalByIdentification(identification, this.resolveCompanyId(req));
  }

  @Get()
  list(@Query() query: any, @Req() req: any) {
    return this.service.list(this.resolveCompanyId(req), query);
  }

  @Get(':id')
  get(@Param('id') id: string, @Req() req: any) {
    return this.service.get(id, this.resolveCompanyId(req), req.user);
  }

  @Post()
  create(@Body() dto: CreateRefereeDto, @Req() req: any) {
    return this.service.create(dto, req.user, this.resolveCompanyId(req));
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateRefereeDto, @Req() req: any) {
    return this.service.update(id, dto, req.user, this.resolveCompanyId(req));
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Query('global') global: string, @Req() req: any) {
    return this.service.remove(id, this.resolveCompanyId(req), global === 'true', req.user);
  }
}
