import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CompanyAccessGuard } from 'src/auth/guards/company-access.guard';
import { PermissionsGuard, RequireAccess } from 'src/auth/guards/permissions.guard';
import { ContactsService } from '../application/contacts.service';
import { BulkCreateContactCategoriesDto, ContactCategoryDto } from '../application/dto/contacts.dto';

@UseGuards(AuthGuard('jwt'), CompanyAccessGuard, PermissionsGuard)
@RequireAccess('MOD-004', 'SUB-CONT-CAT', '/contactos', '/contactos?tab=categorias')
@Controller('contact-categories')
export class ContactCategoriesController {
	constructor(private readonly contactsService: ContactsService) {}

	@Get()
	list(@Req() req: any, @Query('type') type?: string) {
		return this.contactsService.listCategories(req.companyId, type);
	}

	@Post()
	create(@Body() dto: ContactCategoryDto, @Req() req: any) {
		return this.contactsService.createCategory(dto, req.companyId, req.user?.user_id ?? req.user?.id);
	}

	@Post('bulk')
	bulkCreate(@Body() dto: BulkCreateContactCategoriesDto, @Req() req: any) {
		return this.contactsService.bulkCreateCategories(
			dto,
			req.companyId,
			req.user?.user_id ?? req.user?.id,
			req.user?.user_name,
		);
	}

	@Patch(':id')
	update(@Param('id', ParseIntPipe) id: number, @Body() dto: ContactCategoryDto, @Req() req: any) {
		return this.contactsService.updateCategory(id, dto, req.companyId, req.user?.user_id ?? req.user?.id);
	}

	@Patch(':id/toggle-status')
	toggleStatus(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
		return this.contactsService.toggleCategoryStatus(id, req.companyId);
	}

	@Delete(':id')
	remove(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
		return this.contactsService.removeCategory(id, req.companyId);
	}
}
