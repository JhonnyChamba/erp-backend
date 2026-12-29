import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BulkImportLog } from '../../domain/entities/bulk-import-log.entity';
import {
	BulkImportLogRepository,
	CreateBulkImportLogInput,
	ListBulkImportLogFilter,
} from '../../domain/repositories/bulk-import-log.repository';
import { BulkImportLogOrmEntity } from '../persistence/bulk-import-log.orm-entity';

@Injectable()
export class BulkImportLogRepositoryImpl extends BulkImportLogRepository {
	constructor(
		@InjectRepository(BulkImportLogOrmEntity)
		private readonly repo: Repository<BulkImportLogOrmEntity>,
	) {
		super();
	}

	private toDomain(entity: BulkImportLogOrmEntity, hasFileOverride?: boolean): BulkImportLog {
		return new BulkImportLog(
			entity.id,
			entity.company_id,
			entity.module,
			entity.entity_type,
			entity.file_name,
			entity.mime_type,
			Number(entity.file_size || 0),
			Number(entity.total_rows || 0),
			Number(entity.created_count || 0),
			Number(entity.skipped_count || 0),
			Array.isArray(entity.errors) ? entity.errors : [],
			entity.created_by ?? null,
			entity.created_user_name ?? null,
			entity.created_at,
			hasFileOverride !== undefined ? hasFileOverride : Number(entity.file_size || 0) > 0,
		);
	}

	async create(input: CreateBulkImportLogInput): Promise<BulkImportLog> {
		const entity = this.repo.create({
			company_id: input.companyId,
			module: input.module,
			entity_type: input.entityType,
			file_name: input.fileName,
			mime_type: input.mimeType,
			file_size: input.fileSize,
			file_content: input.fileContent,
			total_rows: input.totalRows,
			created_count: input.createdCount,
			skipped_count: input.skippedCount,
			errors: input.errors,
			created_by: input.createdBy,
			created_user_name: input.createdUserName,
		});
		const saved = await this.repo.save(entity);
		return this.toDomain(saved, Boolean(input.fileContent && input.fileContent.length > 0));
	}

	async findByCompany(filter: ListBulkImportLogFilter): Promise<{ items: BulkImportLog[]; total: number }> {
		const qb = this.repo
			.createQueryBuilder('b')
			.select([
				'b.id',
				'b.company_id',
				'b.module',
				'b.entity_type',
				'b.file_name',
				'b.mime_type',
				'b.file_size',
				'b.total_rows',
				'b.created_count',
				'b.skipped_count',
				'b.errors',
				'b.created_by',
				'b.created_user_name',
				'b.created_at',
			])
			.where('b.company_id = :companyId', { companyId: filter.companyId })
			.orderBy('b.id', 'DESC');

		if (filter.module) {
			qb.andWhere('b.module = :module', { module: filter.module.trim().toUpperCase() });
		}
		if (filter.entityType) {
			qb.andWhere('b.entity_type = :entityType', { entityType: filter.entityType.trim().toUpperCase() });
		}

		const page = Math.max(1, filter.page || 1);
		const limit = Math.min(100, Math.max(1, filter.limit || 20));
		qb.skip((page - 1) * limit).take(limit);

		const [rows, total] = await qb.getManyAndCount();
		return {
			items: rows.map((r) => this.toDomain(r)),
			total,
		};
	}

	async findFileById(
		id: number,
		companyId: number,
	): Promise<{ fileName: string; mimeType: string; fileContent: Buffer } | null> {
		const row = await this.repo.findOne({
			where: { id, company_id: companyId },
			select: ['id', 'file_name', 'mime_type', 'file_content'],
		});
		if (!row || !row.file_content) return null;
		return {
			fileName: row.file_name || `carga-masiva-${row.id}.xlsx`,
			mimeType: row.mime_type || 'application/octet-stream',
			fileContent: row.file_content,
		};
	}
}
