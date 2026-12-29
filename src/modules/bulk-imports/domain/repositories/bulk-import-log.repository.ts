import { BulkImportErrorEntry, BulkImportLog } from '../entities/bulk-import-log.entity';

export interface CreateBulkImportLogInput {
	companyId: number;
	module: string;
	entityType: string;
	fileName: string | null;
	mimeType: string | null;
	fileSize: number;
	fileContent: Buffer | null;
	totalRows: number;
	createdCount: number;
	skippedCount: number;
	errors: BulkImportErrorEntry[];
	createdBy: number | null;
	createdUserName: string | null;
}

export interface ListBulkImportLogFilter {
	companyId: number;
	module?: string;
	entityType?: string;
	page: number;
	limit: number;
}

export abstract class BulkImportLogRepository {
	abstract create(input: CreateBulkImportLogInput): Promise<BulkImportLog>;
	abstract findByCompany(filter: ListBulkImportLogFilter): Promise<{ items: BulkImportLog[]; total: number }>;
	abstract findFileById(
		id: number,
		companyId: number,
	): Promise<{ fileName: string; mimeType: string; fileContent: Buffer } | null>;
}
