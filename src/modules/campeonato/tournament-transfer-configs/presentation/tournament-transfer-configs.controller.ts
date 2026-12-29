import { requireCompanyId } from 'src/common/http/company-context';
import { Controller, Get, Put, Body, Param, UseGuards, Request } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CompanyAccessGuard } from 'src/auth/guards/company-access.guard';
import { PermissionsGuard, RequireAccess } from 'src/auth/guards/permissions.guard';
import { TournamentTransferConfigsService } from '../application/tournament-transfer-configs.service';
import { UpsertTournamentTransferConfigDto } from '../application/dto/tournament-transfer-config.dto';

@Controller('campeonato/tournament-transfer-configs')
@UseGuards(AuthGuard('jwt'), CompanyAccessGuard, PermissionsGuard)
@RequireAccess('MOD-010', '/campeonato')
export class TournamentTransferConfigsController {
  constructor(private readonly service: TournamentTransferConfigsService) {}

  private resolveCompanyId(req: any): number {
    return requireCompanyId(req);
  }

  @Get(':editionId')
  getByEdition(@Param('editionId') editionId: string, @Request() req: any) {
    return this.service.getByEdition(editionId, this.resolveCompanyId(req));
  }

  @Put(':editionId')
  upsert(
    @Param('editionId') editionId: string,
    @Body() dto: UpsertTournamentTransferConfigDto,
    @Request() req: any,
  ) {
    return this.service.upsert(editionId, dto, this.resolveCompanyId(req));
  }
}
