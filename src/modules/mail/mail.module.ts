import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CompanyOrmEntity } from 'src/modules/company/infrastructure/persistence/company.orm-entity';
import { InvoiceOrmEntity } from 'src/modules/sales/infrastructure/persistence/invoice.orm-entity';
import { CreditNoteOrmEntity } from 'src/modules/sales/infrastructure/persistence/credit-note.orm-entity';
import { RetentionOrmEntity } from 'src/modules/sales/infrastructure/persistence/retention.orm-entity';
import { PurchaseLiquidationOrmEntity } from 'src/modules/sales/infrastructure/persistence/purchase-liquidation.orm-entity';
import { MAIL_TRANSPORT } from './mail.transport';
import { SmtpMailTransport } from './smtp-mail.transport';
import { RidePdfService } from './ride-pdf.service';
import { VoucherMailService } from './voucher-mail.service';

@Global()
@Module({
	imports: [
		TypeOrmModule.forFeature([
			CompanyOrmEntity,
			InvoiceOrmEntity,
			CreditNoteOrmEntity,
			RetentionOrmEntity,
			PurchaseLiquidationOrmEntity,
		]),
	],
	providers: [
		{
			provide: MAIL_TRANSPORT,
			useClass: SmtpMailTransport,
		},
		RidePdfService,
		VoucherMailService,
	],
	exports: [MAIL_TRANSPORT, RidePdfService, VoucherMailService],
})
export class MailModule {}
