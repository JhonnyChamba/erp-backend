import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CompanyAccessGuard } from 'src/auth/guards/company-access.guard';
import { PermissionsGuard, RequireAccess } from 'src/auth/guards/permissions.guard';
import { ContactsService } from '../application/contacts.service';
import { BulkCreateSellersDto, SellerDto } from '../application/dto/contacts.dto';

// La empresa la valida CompanyAccessGuard (pertenencia del usuario) y queda en req.companyId.
@UseGuards(AuthGuard('jwt'), CompanyAccessGuard, PermissionsGuard)
@RequireAccess('MOD-004', '/contactos', '/contactos?tab=vendedores', '/vendedores')
@Controller('sellers')
export class SellersController {
	constructor(private readonly contactsService: ContactsService) {}

	@Get()
	list(@Req() req: any) {
		return this.contactsService.list('seller', req.companyId);
	}

	@Get('consulta-documento/:identification')
	consultaDocumento(@Param('identification') identification: string) {
		return this.contactsService.consultaDocumento(identification);
	}

	@Get(':id')
	get(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
		return this.contactsService.get('seller', id, req.companyId);
	}

	@Post()
	create(@Body() dto: SellerDto, @Req() req: any) {
		return this.contactsService.create('seller', dto, req.companyId, req.user?.user_id ?? req.user?.id);
	}

	@Post('bulk')
	bulkCreate(@Body() dto: BulkCreateSellersDto, @Req() req: any) {
		return this.contactsService.bulkCreateContacts(
			'seller',
			dto.sellers,
			{ fileName: dto.fileName, mimeType: dto.mimeType, fileBase64: dto.fileBase64 },
			req.companyId,
			req.user?.user_id ?? req.user?.id,
			req.user?.user_name,
		);
	}

	@Patch(':id')
	update(@Param('id', ParseIntPipe) id: number, @Body() dto: SellerDto, @Req() req: any) {
		return this.contactsService.update('seller', id, dto, req.companyId, req.user?.user_id ?? req.user?.id);
	}

	@Patch(':id/toggle-status')
	toggleStatus(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
		return this.contactsService.toggleStatus('seller', id, req.companyId);
	}

	@Delete(':id')
	remove(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
		return this.contactsService.remove('seller', id, req.companyId);
	}
}
