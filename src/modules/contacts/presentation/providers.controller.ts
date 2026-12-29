import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CompanyAccessGuard } from 'src/auth/guards/company-access.guard';
import { PermissionsGuard, RequireAccess } from 'src/auth/guards/permissions.guard';
import { ContactsService } from '../application/contacts.service';
import { BulkCreateProvidersDto, ProviderDto } from '../application/dto/contacts.dto';

// La empresa la valida CompanyAccessGuard (pertenencia del usuario) y queda en req.companyId.
@UseGuards(AuthGuard('jwt'), CompanyAccessGuard, PermissionsGuard)
@RequireAccess('MOD-004', '/contactos', '/contactos?tab=proveedores', '/proveedores')
@Controller('providers')
export class ProvidersController {
	constructor(private readonly contactsService: ContactsService) {}

	@Get()
	list(@Req() req: any) {
		return this.contactsService.list('provider', req.companyId);
	}

	@Get('consulta-documento/:identification')
	consultaDocumento(@Param('identification') identification: string) {
		return this.contactsService.consultaDocumento(identification);
	}

	@Get(':id')
	get(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
		return this.contactsService.get('provider', id, req.companyId);
	}

	@Post()
	create(@Body() dto: ProviderDto, @Req() req: any) {
		return this.contactsService.create('provider', dto, req.companyId, req.user?.user_id ?? req.user?.id);
	}

	@Post('bulk')
	bulkCreate(@Body() dto: BulkCreateProvidersDto, @Req() req: any) {
		return this.contactsService.bulkCreateContacts(
			'provider',
			dto.providers,
			{ fileName: dto.fileName, mimeType: dto.mimeType, fileBase64: dto.fileBase64 },
			req.companyId,
			req.user?.user_id ?? req.user?.id,
			req.user?.user_name,
		);
	}

	@Patch(':id')
	update(@Param('id', ParseIntPipe) id: number, @Body() dto: ProviderDto, @Req() req: any) {
		return this.contactsService.update('provider', id, dto, req.companyId, req.user?.user_id ?? req.user?.id);
	}

	@Patch(':id/toggle-status')
	toggleStatus(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
		return this.contactsService.toggleStatus('provider', id, req.companyId);
	}

	@Delete(':id')
	remove(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
		return this.contactsService.remove('provider', id, req.companyId);
	}
}
