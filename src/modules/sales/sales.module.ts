import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
	InvoiceDetailOrmEntity,
	InvoiceDetailTaxOrmEntity,
	InvoiceOrmEntity,
	InvoiceTaxOrmEntity,
} from './infrastructure/persistence/invoice.orm-entity';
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
import { SriDocumentLogService } from './application/sri-document-log.service';
import { SriAuthorizationPollerService } from './application/sri-authorization-poller.service';
import { SriDocumentLogOrmEntity } from './infrastructure/persistence/sri-document-log.orm-entity';
import { SriCronController } from './presentation/sri-cron.controller';
import { InvoiceController } from './presentation/invoice.controller';
import { CreditNoteController } from './presentation/credit-note.controller';
import { RetentionController } from './presentation/retention.controller';
import { PurchaseLiquidationController } from './presentation/purchase-liquidation.controller';
import { EmissionPointController } from './presentation/emission-point.controller';
import { InventoryItemOrmEntity } from '../inventory/infrastructure/persistence/inventory.orm-entity';
import { CompanyOrmEntity } from '../company/infrastructure/persistence/company.orm-entity';
import { InventoryModule } from '../inventory/inventory.module';
import { ConfigurationModule } from '../configuration/configuration.module';

@Module({
	imports: [
		TypeOrmModule.forFeature([
			InvoiceOrmEntity,
			InvoiceDetailOrmEntity,
			InvoiceDetailTaxOrmEntity,
			InvoiceTaxOrmEntity,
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
			SriDocumentLogOrmEntity,
		]),
		InventoryModule,
		ConfigurationModule,
	],
	controllers: [
		InvoiceController,
		CreditNoteController,
		RetentionController,
		PurchaseLiquidationController,
		EmissionPointController,
		SriCronController,
	],
	providers: [
		InvoiceService,
		CreditNoteService,
		RetentionService,
		PurchaseLiquidationService,
		EmissionPointService,
		SriDocumentFlowService,
		SriDocumentLogService,
		SriAuthorizationPollerService,
	],
	exports: [
		InvoiceService,
		CreditNoteService,
		RetentionService,
		PurchaseLiquidationService,
		EmissionPointService,
		SriDocumentFlowService,
		SriDocumentLogService,
	],
})
export class SalesModule {}

