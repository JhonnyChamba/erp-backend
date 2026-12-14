import {
	Body,
	Controller,
	Get,
	Param,
	ParseIntPipe,
	Post,
	Query,
	Req,
	UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { SuperAdminGuard } from 'src/auth/guards/super-admin.guard';
import {
	AuthenticatedAdminUser,
	CompanyCleanService,
} from '../application/company-clean.service';
import {
	ExecuteCompanyCleanDto,
	GetCleanPlanQueryDto,
	ListCleanHistoryQueryDto,
} from '../application/dto/company-clean.dto';

interface RequestWithUser {
	user?: AuthenticatedAdminUser;
}

@Controller('company-clean')
@UseGuards(AuthGuard('jwt'), SuperAdminGuard)
export class CompanyCleanController {
	constructor(private readonly companyCleanService: CompanyCleanService) {}

	@Get('plan')
	getPlan(@Query() query: GetCleanPlanQueryDto) {
		return this.companyCleanService.getPlan(query.company_id);
	}

	@Post('execute')
	execute(@Body() dto: ExecuteCompanyCleanDto, @Req() req: RequestWithUser) {
		return this.companyCleanService.execute(dto, req.user || {});
	}

	@Get('history')
	listHistory(@Query() query: ListCleanHistoryQueryDto) {
		return this.companyCleanService.listHistory(query);
	}

	@Get('history/:id')
	getHistoryDetail(@Param('id', ParseIntPipe) id: number) {
		return this.companyCleanService.getHistoryDetail(id);
	}
}
