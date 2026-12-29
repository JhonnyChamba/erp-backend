import { requireCompanyId } from 'src/common/http/company-context';
import { Controller, Get, Param, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CompanyAccessGuard } from 'src/auth/guards/company-access.guard';
import { PermissionsGuard, RequireAccess } from 'src/auth/guards/permissions.guard';
import { TeamPaymentOrdersService } from '../application/team-payment-orders.service';

@UseGuards(AuthGuard('jwt'), CompanyAccessGuard, PermissionsGuard)
@RequireAccess('MOD-010', '/campeonato')
@Controller('campeonato/team-payment-orders')
export class TeamPaymentOrdersController {
  constructor(private readonly service: TeamPaymentOrdersService) {}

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
}
