import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
	InventoryCategoryOrmEntity,
	InventoryItemOrmEntity,
	InventoryItemTaxOrmEntity,
	InventoryServiceOrmEntity,
	InventoryServiceTaxOrmEntity,
	InventorySubcontractOrmEntity,
	InventorySubcontractTaxOrmEntity,
	InventoryWarehouseOrmEntity,
	ItemOrmEntity,
	ItemTaxOrmEntity,
	InventoryBalanceOrmEntity,
	InventoryMovementOrmEntity,
} from './infrastructure/persistence/inventory.orm-entity';
import { InventoryService } from './application/inventory.service';
import { InventoryController } from './presentation/inventory.controller';
import { ConfigurationModule } from '../configuration/configuration.module';
import { BulkImportsModule } from '../bulk-imports/bulk-imports.module';

@Module({
	imports: [
		TypeOrmModule.forFeature([
			InventoryItemOrmEntity,
			InventoryItemTaxOrmEntity,
			InventoryServiceOrmEntity,
			InventoryServiceTaxOrmEntity,
			InventorySubcontractOrmEntity,
			InventorySubcontractTaxOrmEntity,
			InventoryCategoryOrmEntity,
			InventoryWarehouseOrmEntity,
			ItemOrmEntity,
			ItemTaxOrmEntity,
			InventoryBalanceOrmEntity,
			InventoryMovementOrmEntity,
		]),
		ConfigurationModule,
		BulkImportsModule,
	],
	controllers: [InventoryController],
	providers: [InventoryService],
	exports: [InventoryService],
})
export class InventoryModule {}

