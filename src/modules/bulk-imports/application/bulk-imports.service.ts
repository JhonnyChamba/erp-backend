import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import * as path from 'path';
import { BulkImportErrorEntry, BulkImportLog } from '../domain/entities/bulk-import-log.entity';
import { BulkImportLogRepository, ListBulkImportLogFilter } from '../domain/repositories/bulk-import-log.repository';

const MAX_BULK_FILE_BYTES = 2 * 1024 * 1024;

export interface RecordBulkImportInput {
	companyId: number;
	module: string;
	entityType: string;
	fileName?: string | null;
	mimeType?: string | null;
	fileBase64?: string | null;
	totalRows: number;
	createdCount: number;
	skippedCount: number;
	errors: BulkImportErrorEntry[];
	createdBy?: number | null;
	createdUserName?: string | null;
}

@Injectable()
export class BulkImportsService {
	constructor(private readonly bulkImportLogRepo: BulkImportLogRepository) {}

	private decodeFileBase64(fileBase64?: string | null): Buffer | null {
		if (!fileBase64 || typeof fileBase64 !== 'string') return null;
		const trimmed = fileBase64.trim();
		if (!trimmed) return null;

		const cleanBase64 =
			trimmed.startsWith('data:') && trimmed.includes(',')
				? trimmed.slice(trimmed.indexOf(',') + 1)
				: trimmed;

		const buffer = Buffer.from(cleanBase64, 'base64');
		if (buffer.length === 0) return null;
		if (buffer.length > MAX_BULK_FILE_BYTES) {
			throw new BadRequestException('El archivo de carga masiva excede el máximo permitido (2 MB).');
		}
		return buffer;
	}

	async recordImport(input: RecordBulkImportInput): Promise<BulkImportLog> {
		const fileContent = this.decodeFileBase64(input.fileBase64);
		const safeFileName = input.fileName?.trim()
			? path.basename(input.fileName.trim()).slice(0, 255)
			: null;
		const safeMimeType = input.mimeType?.trim()
			? input.mimeType.trim().slice(0, 120)
			: null;

		return this.bulkImportLogRepo.create({
			companyId: input.companyId,
			module: input.module.trim().slice(0, 60),
			entityType: input.entityType.trim().slice(0, 60),
			fileName: safeFileName,
			mimeType: safeMimeType,
			fileSize: fileContent ? fileContent.length : 0,
			fileContent,
			totalRows: input.totalRows,
			createdCount: input.createdCount,
			skippedCount: input.skippedCount,
			errors: input.errors ?? [],
			createdBy: input.createdBy ?? null,
			createdUserName: input.createdUserName?.trim() ? input.createdUserName.trim().slice(0, 150) : null,
		});
	}

	async listByCompany(filter: ListBulkImportLogFilter): Promise<{ items: BulkImportLog[]; total: number }> {
		const page = Math.max(1, Number(filter.page || 1));
		const limit = Math.min(100, Math.max(1, Number(filter.limit || 20)));
		return this.bulkImportLogRepo.findByCompany({
			companyId: filter.companyId,
			module: filter.module?.trim() || undefined,
			entityType: filter.entityType?.trim() || undefined,
			page,
			limit,
		});
	}

	async downloadFile(
		id: number,
		companyId: number,
	): Promise<{ fileName: string; mimeType: string; fileContent: Buffer }> {
		const file = await this.bulkImportLogRepo.findFileById(id, companyId);
		if (!file) {
			throw new NotFoundException('Archivo de carga masiva no encontrado.');
		}
		return file;
	}
}
