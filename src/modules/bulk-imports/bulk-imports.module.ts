import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BulkImportLogOrmEntity } from './infrastructure/persistence/bulk-import-log.orm-entity';
import { BulkImportLogRepository } from './domain/repositories/bulk-import-log.repository';
import { BulkImportLogRepositoryImpl } from './infrastructure/repositories/bulk-import-log.repository.impl';
import { BulkImportsService } from './application/bulk-imports.service';
import { BulkImportsController } from './presentation/bulk-imports.controller';

@Module({
	imports: [TypeOrmModule.forFeature([BulkImportLogOrmEntity])],
	controllers: [BulkImportsController],
	providers: [
		BulkImportsService,
		{
			provide: BulkImportLogRepository,
			useClass: BulkImportLogRepositoryImpl,
		},
	],
	exports: [BulkImportsService],
})
export class BulkImportsModule {}
