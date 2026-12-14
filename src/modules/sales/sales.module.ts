import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
	InvoiceDetailOrmEntity,
	InvoiceDetailTaxOrmEntity,
	InvoiceOrmEntity,
	InvoiceTaxOrmEntity,
} from './infrastructure/persistence/invoice.orm-entity';
import { TaxCatalogOrmEntity } from './infrastructure/persistence/tax-catalog.orm-entity';
import { CreditNoteOrmEntity, CreditNoteDetailOrmEntity } from './infrastructure/persistence/credit-note.orm-entity';
import { RetentionOrmEntity, RetentionDetailOrmEntity } from './infrastructure/persistence/retention.orm-entity';
import {
	PurchaseLiquidationOrmEntity,
	PurchaseLiquidationDetailOrmEntity,
} from './infrastructure/persistence/purchase-liquidation.orm-entity';
import { PurchaseOrmEntity } from '../purchases/infrastructure/persistence/purchase.orm-entity';
import { EmissionPointOrmEntity, EmissionPointSequenceOrmEntity } from './infrastructure/persistence/emission-point.orm-entity';
import { BranchCompanyOrmEntity } from '../branch-company/infrastructure/persistence/branch-company.orm-entity';
import { InvoiceService } from './application/invoice.service';
import { CreditNoteService } from './application/credit-note.service';
import { RetentionService } from './application/retention.service';
import { PurchaseLiquidationService } from './application/purchase-liquidation.service';
import { EmissionPointService } from './application/emission-point.service';
import { SriDocumentFlowService } from './application/sri-document-flow.service';
import { TaxCatalogService } from './application/tax-catalog.service';
import { InvoiceController } from './presentation/invoice.controller';
import { CreditNoteController } from './presentation/credit-note.controller';
import { RetentionController } from './presentation/retention.controller';
import { PurchaseLiquidationController } from './presentation/purchase-liquidation.controller';
import { EmissionPointController } from './presentation/emission-point.controller';
import { TaxCatalogController } from './presentation/tax-catalog.controller';
import { InventoryItemOrmEntity } from '../inventory/infrastructure/persistence/inventory.orm-entity';
import { CompanyOrmEntity } from '../company/infrastructure/persistence/company.orm-entity';
import { InventoryModule } from '../inventory/inventory.module';

@Module({
	imports: [
		TypeOrmModule.forFeature([
			InvoiceOrmEntity,
			InvoiceDetailOrmEntity,
			InvoiceDetailTaxOrmEntity,
			InvoiceTaxOrmEntity,
			TaxCatalogOrmEntity,
			CreditNoteOrmEntity,
			CreditNoteDetailOrmEntity,
			RetentionOrmEntity,
			RetentionDetailOrmEntity,
			PurchaseLiquidationOrmEntity,
			PurchaseLiquidationDetailOrmEntity,
			PurchaseOrmEntity,
			EmissionPointOrmEntity,
			EmissionPointSequenceOrmEntity,
			BranchCompanyOrmEntity,
			InventoryItemOrmEntity,
			CompanyOrmEntity,
		]),
		InventoryModule,
	],
	controllers: [
		InvoiceController,
		CreditNoteController,
		RetentionController,
		PurchaseLiquidationController,
		EmissionPointController,
		TaxCatalogController,
	],
	providers: [
		InvoiceService,
		CreditNoteService,
		RetentionService,
		PurchaseLiquidationService,
		EmissionPointService,
		SriDocumentFlowService,
		TaxCatalogService,
	],
	exports: [
		InvoiceService,
		CreditNoteService,
		RetentionService,
		PurchaseLiquidationService,
		EmissionPointService,
		SriDocumentFlowService,
		TaxCatalogService,
	],
})
export class SalesModule {}

