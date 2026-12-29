import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CustomerOrmEntity, ProviderOrmEntity, SellerOrmEntity, ContactCategoryOrmEntity } from './infrastructure/persistence/contacts.orm-entity';
import { ContactsService } from './application/contacts.service';
import { CustomersController } from './presentation/customers.controller';
import { ProvidersController } from './presentation/providers.controller';
import { SellersController } from './presentation/sellers.controller';
import { ContactCategoriesController } from './presentation/contact-categories.controller';
import { BulkImportsModule } from '../bulk-imports/bulk-imports.module';

@Module({
	imports: [
		TypeOrmModule.forFeature([CustomerOrmEntity, ProviderOrmEntity, SellerOrmEntity, ContactCategoryOrmEntity]),
		BulkImportsModule,
	],
	controllers: [CustomersController, ProvidersController, SellersController, ContactCategoriesController],
	providers: [ContactsService],
	exports: [ContactsService],
})
export class ContactsModule {}
