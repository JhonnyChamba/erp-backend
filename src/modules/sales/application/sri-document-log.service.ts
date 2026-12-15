import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
	SriDocumentLogOrmEntity,
	SriLogDocumentType,
	SriLogSource,
} from '../infrastructure/persistence/sri-document-log.orm-entity';

@Injectable()
export class SriDocumentLogService {
	constructor(
		@InjectRepository(SriDocumentLogOrmEntity)
		private readonly logRepo: Repository<SriDocumentLogOrmEntity>,
	) {}

	async record(params: {
		companyId: number;
		documentType: SriLogDocumentType;
		documentId: number;
		previousStatus: string | null;
		newStatus: string;
		sriMessage?: string | null;
		source?: SriLogSource;
	}): Promise<void> {
		try {
			await this.logRepo.save(
				this.logRepo.create({
					company: { id: params.companyId } as any,
					document_type: params.documentType,
					document_id: params.documentId,
					previous_status: params.previousStatus ?? null,
					new_status: params.newStatus,
					sri_message: params.sriMessage ? String(params.sriMessage).slice(0, 2000) : null,
					source: params.source ?? 'USER',
				}),
			);
		} catch {
			// La bitácora nunca debe interrumpir una emisión
		}
	}

	async listForDocument(
		companyId: number,
		documentType: SriLogDocumentType,
		documentId: number,
	): Promise<SriDocumentLogOrmEntity[]> {
		return this.logRepo.find({
			where: {
				company: { id: companyId },
				document_type: documentType,
				document_id: documentId,
			},
			order: { created_at: 'DESC', id: 'DESC' },
		});
	}
}
