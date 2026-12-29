export interface BulkImportErrorEntry {
	row: number;
	code: string;
	name: string;
	message: string;
}

export class BulkImportLog {
	constructor(
		public readonly id: number,
		public readonly companyId: number,
		public readonly module: string,
		public readonly entityType: string,
		public readonly fileName: string | null,
		public readonly mimeType: string | null,
		public readonly fileSize: number,
		public readonly totalRows: number,
		public readonly createdCount: number,
		public readonly skippedCount: number,
		public readonly errors: BulkImportErrorEntry[],
		public readonly createdBy: number | null,
		public readonly createdUserName: string | null,
		public readonly createdAt: Date,
		public readonly hasFile: boolean = false,
	) {}
}
