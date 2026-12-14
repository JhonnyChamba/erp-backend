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
import { SuperAdminGuard } from 'src/auth/guards/super-admin.guard';
import { TaxService } from '../application/tax.service';
import { CreateTaxDto, UpdateTaxDto } from '../application/dto/tax.dto';

@Controller('taxes')
export class TaxController {
	constructor(private readonly taxService: TaxService) {}

	@UseGuards(AuthGuard('jwt'))
	@Get()
	list(@Query('active') activeQuery?: string) {
		const onlyActive = activeQuery === 'true' || activeQuery === '1';
		return this.taxService.list(onlyActive);
	}

	@UseGuards(AuthGuard('jwt'))
	@Get(':id')
	get(@Param('id', ParseIntPipe) id: number) {
		return this.taxService.get(id);
	}

	@UseGuards(AuthGuard('jwt'), SuperAdminGuard)
	@Post()
	create(@Body() dto: CreateTaxDto, @Req() req: any) {
		return this.taxService.create(dto, req.user?.user_id ?? req.user?.id);
	}

	@UseGuards(AuthGuard('jwt'), SuperAdminGuard)
	@Patch(':id')
	update(
		@Param('id', ParseIntPipe) id: number,
		@Body() dto: UpdateTaxDto,
		@Req() req: any,
	) {
		return this.taxService.update(id, dto, req.user?.user_id ?? req.user?.id);
	}

	@UseGuards(AuthGuard('jwt'), SuperAdminGuard)
	@Patch(':id/toggle-status')
	toggleStatus(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
		return this.taxService.toggleStatus(id, req.user?.user_id ?? req.user?.id);
	}

	@UseGuards(AuthGuard('jwt'), SuperAdminGuard)
	@Delete(':id')
	remove(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
		return this.taxService.remove(id, req.user?.user_id ?? req.user?.id);
	}
}
