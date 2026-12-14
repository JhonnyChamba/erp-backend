import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from 'src/auth/auth.module';
import { CompanyOrmEntity } from 'src/modules/company/infrastructure/persistence/company.orm-entity';
import { CompanyCleanService } from './application/company-clean.service';
import { CompanyCleanHistoryOrmEntity } from './infrastructure/persistence/company-clean-history.orm-entity';
import { CompanyCleanController } from './presentation/company-clean.controller';

@Module({
	imports: [
		AuthModule,
		TypeOrmModule.forFeature([CompanyOrmEntity, CompanyCleanHistoryOrmEntity]),
	],
	controllers: [CompanyCleanController],
	providers: [CompanyCleanService],
	exports: [CompanyCleanService],
})
export class CompanyCleanModule {}
