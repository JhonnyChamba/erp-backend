import { Injectable, NotFoundException, BadRequestException, Optional } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { randomInt } from 'crypto';
import { RetentionOrmEntity, RetentionDetailOrmEntity } from '../infrastructure/persistence/retention.orm-entity';
import { PurchaseOrmEntity } from 'src/modules/purchases/infrastructure/persistence/purchase.orm-entity';
import { BranchCompanyOrmEntity } from 'src/modules/branch-company/infrastructure/persistence/branch-company.orm-entity';
import { CompanyOrmEntity } from 'src/modules/company/infrastructure/persistence/company.orm-entity';
import { CreateRetentionDto } from './dto/create-retention.dto';
import { decryptSecret } from 'src/common/crypto/secret-crypto';
import { buildRetentionXml, todayInEcuador } from './sri-xml.builder';
import { loadP12, signXadesBes } from './sri-signer';
import {
	isAlreadyRegisteredAccessKeyError,
	sleep,
	sriAuthorization,
	SriCommunicationError,
	sriReception,
	SriEnvironment,
	SriMessage,
} from './sri-client';
import { SriDocumentLogService } from './sri-document-log.service';
import { VoucherMailService } from 'src/modules/mail/voucher-mail.service';

const RETENTION_SEQUENCE_TYPE = 'COMPROBANTES DE RETENCIÓN';

@Injectable()
export class RetentionService {
	constructor(
		@InjectRepository(RetentionOrmEntity)
		private readonly retentionRepo: Repository<RetentionOrmEntity>,
		@InjectRepository(RetentionDetailOrmEntity)
		private readonly detailRepo: Repository<RetentionDetailOrmEntity>,
		@InjectRepository(PurchaseOrmEntity)
		private readonly purchaseRepo: Repository<PurchaseOrmEntity>,
		@InjectRepository(CompanyOrmEntity)
		private readonly companyRepo: Repository<CompanyOrmEntity>,
		@InjectDataSource()
		private readonly dataSource: DataSource,
		@Optional()
		private readonly sriLogService?: SriDocumentLogService,
		@Optional()
		private readonly voucherMailService?: VoucherMailService,
	) {}

	/**
	 * Genera la clave de acceso de 49 dígitos según especificación del SRI Ecuador para Retenciones (codDoc = '07').
	 */
	private generateSRIAccessKey(
		issueDate: string,
		ruc: string,
		establishment: string,
		emissionPoint: string,
		sequential: string,
		environment = '1',
	): string {
		const cleanDate = issueDate.replace(/-/g, '');
		const parts = cleanDate.match(/^(\d{4})(\d{2})(\d{2})$/);
		const ddmmyyyy = parts ? `${parts[3]}${parts[2]}${parts[1]}` : cleanDate;
		const docType = '07'; // 07: Comprobante de Retención
		const cleanRuc = (ruc || '').padStart(13, '0').slice(-13);
		const env = environment === '2' ? '2' : '1';
		const serie = `${establishment.padStart(3, '0')}${emissionPoint.padStart(3, '0')}`;
		const seq = sequential.padStart(9, '0');
		const numericCode = String(randomInt(10000000, 100000000));
		const emissionType = '1';

		const base48 = `${ddmmyyyy}${docType}${cleanRuc}${env}${serie}${seq}${numericCode}${emissionType}`;

		const weights = [2, 3, 4, 5, 6, 7];
		let sum = 0;
		let weightIdx = 0;
		for (let i = base48.length - 1; i >= 0; i--) {
			sum += parseInt(base48[i], 10) * weights[weightIdx];
			weightIdx = (weightIdx + 1) % weights.length;
		}
		const mod = sum % 11;
		let checkDigit = 11 - mod;
		if (checkDigit === 11) checkDigit = 0;
		if (checkDigit === 10) checkDigit = 1;

		return `${base48}${checkDigit}`;
	}

	private async getNextSequential(
		manager: EntityManager,
		companyId: number,
		branchId: number,
		establishment: string,
		emissionPoint: string,
	): Promise<string> {
		let maxCorrelative = 0;

		const seqRes = await manager.query(
			`
			SELECT s.correlative
			FROM tab_emission_point_sequence s
			INNER JOIN tab_emission_point p ON p.id = s.emission_point_id
			WHERE p.company_id = $1
			  AND p.branch_id = $2
			  AND p.serie = $3
			  AND s.document_type = $4
			  AND s.enabled = true
			LIMIT 1 FOR UPDATE OF s;
		`,
			[companyId, branchId, emissionPoint, RETENTION_SEQUENCE_TYPE],
		);
		if (seqRes && seqRes.length > 0) {
			maxCorrelative = Number(seqRes[0].correlative) || 0;
		}

		const last = await manager
			.createQueryBuilder(RetentionOrmEntity, 'r')
			.where('r.company_id = :companyId', { companyId })
			.andWhere('r.establishment = :establishment', { establishment })
			.andWhere('r.emission_point = :emissionPoint', { emissionPoint })
			.andWhere('r.deleted = false')
			.orderBy('CAST(r.sequential AS BIGINT)', 'DESC')
			.getOne();

		const lastFromTable = last ? parseInt(last.sequential, 10) || 0 : 0;
		const nextNum = Math.max(maxCorrelative, lastFromTable) + 1;
		return String(nextNum).padStart(9, '0');
	}

	private buildSriResult(
		id: number,
		sri_status: string,
		message: string,
		messages: SriMessage[] = [],
		authorizationNumber?: string | null,
		authorizationDate?: Date | null,
	) {
		return {
			id,
			sri_status,
			message,
			messages,
			authorizationNumber: authorizationNumber || null,
			authorizationDate: authorizationDate || null,
		};
	}

	private formatFiscalPeriod(issueDate: string, explicit?: string): string {
		if (explicit && /^\d{2}\/\d{4}$/.test(explicit.trim())) {
			return explicit.trim();
		}
		const m = String(issueDate || '').match(/^(\d{4})-(\d{2})-\d{2}/);
		if (m) return `${m[2]}/${m[1]}`;
		const now = todayInEcuador().split('-');
		return `${now[1]}/${now[0]}`;
	}

	async create(dto: CreateRetentionDto, companyId: number, userId?: number, idempotencyKey?: string) {
		if (!dto.details || dto.details.length === 0) {
			throw new BadRequestException('El comprobante de retención debe tener al menos un impuesto retenido.');
		}

		const resolvedKey = (idempotencyKey || (dto as any).idempotency_key || '').trim() || undefined;
		if (resolvedKey) {
			const existing = await this.retentionRepo.findOne({
				where: { company: { id: companyId }, idempotency_key: resolvedKey, deleted: false },
				relations: ['details'],
			});
			if (existing) {
				return existing;
			}
		}

		const company = await this.companyRepo.findOne({ where: { id: companyId, deleted: false } });
		if (!company) throw new NotFoundException('Empresa no encontrada.');

		const saved = await this.dataSource.transaction(async (manager) => {
			let purchase: PurchaseOrmEntity | null = null;
			if (dto.purchase_id) {
				purchase = await manager.findOne(PurchaseOrmEntity, {
					where: { id: Number(dto.purchase_id), company: { id: companyId } },
				});
				if (!purchase) {
					throw new NotFoundException('Compra no encontrada para esta empresa.');
				}
			}

			let branch: BranchCompanyOrmEntity | null = null;
			const targetBranchId = dto.branch_id ?? purchase?.branch_id ?? null;
			if (targetBranchId) {
				branch = await manager.findOne(BranchCompanyOrmEntity, {
					where: { id: Number(targetBranchId), company: { id: companyId }, deleted: false },
				});
			}
			if (!branch) {
				branch = await manager.findOne(BranchCompanyOrmEntity, {
					where: { company: { id: companyId }, is_matrix: true, deleted: false },
				});
			}
			if (!branch) {
				branch = await manager.findOne(BranchCompanyOrmEntity, {
					where: { company: { id: companyId }, deleted: false },
				});
			}
			if (!branch) throw new BadRequestException('No existe ninguna sucursal configurada para esta empresa.');

			const establishment = (branch.code || '001').padStart(3, '0');
			const emissionPoint = (dto.emission_point || branch.emission_point || company.default_emission_point || '001').padStart(3, '0');
			const issueDate = dto.issue_date || todayInEcuador();
			const fiscalPeriod = this.formatFiscalPeriod(issueDate, dto.fiscal_period);

			const sequential = await this.getNextSequential(manager, companyId, branch.id, establishment, emissionPoint);
			const retentionNumber = `${establishment}-${emissionPoint}-${sequential}`;
			const accessKey = this.generateSRIAccessKey(
				issueDate,
				company.ruc,
				establishment,
				emissionPoint,
				sequential,
				company.sri_environment || '1',
			);

			let totalRetained = 0;
			const detailEntities: RetentionDetailOrmEntity[] = dto.details.map((d) => {
				const taxBase = Number(d.tax_base || 0);
				const pct = Number(d.retention_percentage || 0);
				const retained = Number((taxBase * (pct / 100)).toFixed(2));
				totalRetained += retained;

				return manager.create(RetentionDetailOrmEntity, {
					tax_code: d.tax_code,
					retention_code: d.retention_code.trim(),
					description: (d.description || `Retención código ${d.retention_code}`).trim(),
					tax_base: taxBase,
					retention_percentage: pct,
					retained_value: retained,
				});
			});
			totalRetained = Number(totalRetained.toFixed(2));

			const entity = manager.create(RetentionOrmEntity, {
				company: { id: companyId } as any,
				purchase,
				branch_id: branch.id,
				branch_address: branch.address || company.address_matriz || null,
				logo_url: branch.logo_url || company.logo_url || null,
				establishment,
				emission_point: emissionPoint,
				sequential,
				retention_number: retentionNumber,
				issue_date: issueDate,
				fiscal_period: fiscalPeriod,
				subject_id_type: dto.subject_id_type || purchase?.provider_id_type || '04',
				subject_id_number: (dto.subject_id_number || purchase?.provider_id_number || '').trim(),
				subject_name: (dto.subject_name || purchase?.provider_name || '').trim(),
				subject_address: (dto.subject_address ?? purchase?.provider_address ?? '').trim(),
				subject_email: (dto.subject_email ?? purchase?.provider_email ?? '').trim(),
				subject_phone: (dto.subject_phone ?? purchase?.provider_phone ?? '').trim(),
				support_doc_type: (dto.support_doc_type || '01').padStart(2, '0'),
				support_doc_number: (dto.support_doc_number || purchase?.invoice_number || '').trim(),
				support_doc_date: dto.support_doc_date || purchase?.issue_date || issueDate,
				total_retained: totalRetained,
				access_key: accessKey,
				status: 'ISSUED',
				notes: dto.notes?.trim() || '',
				created_by: userId,
				enabled: true,
				deleted: false,
				details: detailEntities,
			});

			const persisted = await manager.save(RetentionOrmEntity, entity);

			const numericSeq = parseInt(sequential, 10);
			if (!isNaN(numericSeq)) {
				await manager.query(
					`
					UPDATE tab_emission_point_sequence s
					SET correlative = $1, updated_at = NOW()
					FROM tab_emission_point p
					WHERE s.emission_point_id = p.id
					  AND p.company_id = $2
					  AND p.branch_id = $3
					  AND p.serie = $4
					  AND s.document_type = $5
					  AND s.correlative < $1;
				`,
					[numericSeq, companyId, branch.id, emissionPoint, RETENTION_SEQUENCE_TYPE],
				);

				await manager.query(
					`
					INSERT INTO tab_emission_point_sequence (company_id, emission_point_id, document_type, document_code, serie, correlative, enabled, created_at, updated_at)
					SELECT p.company_id, p.id, $5, '07', p.serie, $1, true, NOW(), NOW()
					FROM tab_emission_point p
					WHERE p.company_id = $2 AND p.branch_id = $3 AND p.serie = $4
					  AND NOT EXISTS (
						SELECT 1 FROM tab_emission_point_sequence s
						WHERE s.emission_point_id = p.id AND s.document_type = $5
					  );
				`,
					[numericSeq, companyId, branch.id, emissionPoint, RETENTION_SEQUENCE_TYPE],
				);
			}

			return persisted;
		});

		if (resolvedKey) {
			await this.retentionRepo.update({ id: saved.id }, { idempotency_key: resolvedKey });
		}
		await this.sriLogService?.record({
			companyId,
			documentType: 'RETENTION',
			documentId: saved.id,
			previousStatus: null,
			newStatus: saved.sri_status || 'NOT_SENT',
			sriMessage: 'Comprobante de retención creado en el sistema.',
			source: 'USER',
		});

		// Envío automático al SRI si la empresa tiene activado auto_send_sri y firma .p12
		if (company.auto_send_sri) {
			try {
				await this.sendToSri(saved.id, companyId);
			} catch {
				// El comprobante queda emitido en estado NOT_SENT / RETURNED para reintento manual
			}
		}

		return this.findById(saved.id, companyId);
	}

	async list(companyId: number, options?: { branchId?: number; purchaseId?: number; search?: string }) {
		const qb = this.retentionRepo
			.createQueryBuilder('r')
			.leftJoinAndSelect('r.details', 'details')
			.leftJoinAndSelect('r.purchase', 'purchase')
			.where('r.company_id = :companyId', { companyId })
			.andWhere('r.deleted = false')
			.orderBy('r.id', 'DESC');

		if (options?.branchId) {
			qb.andWhere('r.branch_id = :branchId', { branchId: options.branchId });
		}
		if (options?.purchaseId) {
			qb.andWhere('r.purchase_id = :purchaseId', { purchaseId: options.purchaseId });
		}
		if (options?.search) {
			qb.andWhere(
				'(r.retention_number ILIKE :s OR r.subject_name ILIKE :s OR r.subject_id_number ILIKE :s OR r.support_doc_number ILIKE :s)',
				{ s: `%${options.search}%` },
			);
		}

		return qb.getMany();
	}

	async findById(id: number, companyId: number) {
		const ret = await this.retentionRepo.findOne({
			where: { id, company: { id: companyId }, deleted: false },
			relations: ['details', 'purchase', 'company'],
		});
		if (!ret) throw new NotFoundException('Comprobante de retención no encontrado.');
		return ret;
	}

	async getNextSequentialPreview(companyId: number, branchId: number, emissionPoint: string) {
		const branch = await this.dataSource.getRepository(BranchCompanyOrmEntity).findOne({
			where: { id: branchId, company: { id: companyId }, deleted: false },
		});
		const establishment = branch ? branch.code.padStart(3, '0') : '001';
		const sequential = await this.getNextSequential(this.retentionRepo.manager, companyId, branchId, establishment, emissionPoint);
		return {
			establishment,
			emission_point: emissionPoint,
			sequential,
			full_number: `${establishment}-${emissionPoint}-${sequential}`,
		};
	}

	async sendToSri(id: number, companyId: number) {
		const ret = await this.findById(id, companyId);
		if (ret.status === 'CANCELED') {
			throw new BadRequestException('No se puede enviar al SRI un comprobante de retención anulado.');
		}

		if (ret.sri_status === 'AUTHORIZED') {
			return this.buildSriResult(
				id,
				'AUTHORIZED',
				'Este comprobante de retención ya está autorizado por el SRI.',
				ret.sri_messages || [],
				ret.sri_authorization_number,
				ret.sri_authorization_date,
			);
		}
		if (ret.sri_status === 'IN_PROCESS') {
			return this.checkSriAuthorization(id, companyId);
		}

		const company = await this.companyRepo
			.createQueryBuilder('c')
			.addSelect(['c.cert_p12_base64', 'c.cert_password_enc'])
			.where('c.id = :companyId', { companyId })
			.getOne();
		if (!company) throw new NotFoundException('Empresa no encontrada.');

		const stored = await this.retentionRepo
			.createQueryBuilder('r')
			.select('r.id')
			.addSelect('r.signed_xml')
			.where('r.id = :id AND r.company_id = :companyId AND r.deleted = false', { id, companyId })
			.getOne();
		const wasRejected = ret.sri_status === 'RETURNED' || ret.sri_status === 'NOT_AUTHORIZED';

		let signedXml: string;
		if (!wasRejected && ret.sign_status === 'SIGNED' && stored?.signed_xml) {
			signedXml = stored.signed_xml;
		} else {
			if (!company.cert_p12_base64 || !company.cert_password_enc) {
				throw new BadRequestException('La empresa no tiene configurada la firma electrónica (.p12) en Configuración > Empresas.');
			}
			try {
				const parsedP12 = loadP12(company.cert_p12_base64, decryptSecret(company.cert_password_enc));
				if (parsedP12.notAfter.getTime() < Date.now()) {
					throw new Error(`La firma electrónica caducó el ${parsedP12.notAfter.toISOString().slice(0, 10)}.`);
				}
				const canonicalXml = buildRetentionXml(ret, ret.details || [], company);
				signedXml = signXadesBes(canonicalXml, parsedP12);
			} catch (e: any) {
				throw new BadRequestException(e?.message || 'No se pudo firmar el comprobante de retención.');
			}
			await this.retentionRepo.update({ id }, { signed_xml: signedXml, signed_at: new Date(), sign_status: 'SIGNED' });
		}

		const env: SriEnvironment = company.sri_environment === '2' ? '2' : '1';
		const prevStatus = ret.sri_status || 'NOT_SENT';
		let receptionRes;
		try {
			receptionRes = await sriReception(signedXml, env);
		} catch (e: any) {
			if (e instanceof SriCommunicationError) {
				const msg = [{ identificador: 'COM', mensaje: e.message, tipo: 'ERROR' }];
				await this.retentionRepo.update(
					{ id, company: { id: companyId } },
					{ sri_status: 'COMMUNICATION_ERROR', sri_messages: msg, sri_last_checked_at: new Date() },
				);
				await this.sriLogService?.record({
					companyId,
					documentType: 'RETENTION',
					documentId: id,
					previousStatus: prevStatus,
					newStatus: 'COMMUNICATION_ERROR',
					sriMessage: e.message,
					source: 'USER',
				});
				return this.buildSriResult(id, 'COMMUNICATION_ERROR', e.message, msg);
			}
			throw new BadRequestException(e?.message || 'No se pudo enviar el comprobante de retención al SRI.');
		}

		const sentAt = new Date();
		if (receptionRes.estado !== 'RECIBIDA') {
			const messages = receptionRes.mensajes || [];
			if (isAlreadyRegisteredAccessKeyError(messages)) {
				await this.retentionRepo.update(
					{ id, company: { id: companyId } },
					{ sri_status: 'IN_PROCESS', sri_sent_at: sentAt },
				);
				return this.checkSriAuthorization(id, companyId, 2);
			}
			await this.retentionRepo.update(
				{ id, company: { id: companyId } },
				{ sri_status: 'RETURNED', sri_sent_at: sentAt, sri_messages: messages, sri_response_xml: receptionRes.rawXml || null },
			);
			await this.sriLogService?.record({
				companyId,
				documentType: 'RETENTION',
				documentId: id,
				previousStatus: prevStatus,
				newStatus: 'RETURNED',
				sriMessage: messages?.[0]?.mensaje || 'Comprobante de retención devuelto por el SRI.',
				source: 'USER',
			});
			return this.buildSriResult(id, 'RETURNED', 'El SRI devolvió el comprobante de retención por inconsistencias.', messages);
		}

		await this.retentionRepo.update(
			{ id, company: { id: companyId } },
			{ sri_status: 'IN_PROCESS', sri_sent_at: sentAt, sri_messages: receptionRes.mensajes || [], sri_response_xml: receptionRes.rawXml || null },
		);
		await this.sriLogService?.record({
			companyId,
			documentType: 'RETENTION',
			documentId: id,
			previousStatus: prevStatus,
			newStatus: 'IN_PROCESS',
			sriMessage: 'Retención recibida por el SRI.',
			source: 'USER',
		});

		await sleep(2000);
		try {
			return await this.checkSriAuthorization(id, companyId, 3);
		} catch (e: any) {
			return this.buildSriResult(
				id,
				'IN_PROCESS',
				e?.message || 'Comprobante recibido por el SRI; consulte la autorización en unos segundos.',
				receptionRes.mensajes || [],
			);
		}
	}

	async checkSriAuthorization(id: number, companyId: number, maxAttempts = 1) {
		const ret = await this.findById(id, companyId);
		if (!ret.access_key) {
			throw new BadRequestException('El comprobante de retención no tiene clave de acceso.');
		}
		if (ret.sri_status === 'AUTHORIZED') {
			return this.buildSriResult(
				id,
				'AUTHORIZED',
				'Este comprobante de retención ya está autorizado por el SRI.',
				ret.sri_messages || [],
				ret.sri_authorization_number,
				ret.sri_authorization_date,
			);
		}

		const company = await this.companyRepo.findOne({ where: { id: companyId } });
		const env: SriEnvironment = company?.sri_environment === '2' ? '2' : '1';

		const prevStatus = ret.sri_status || 'NOT_SENT';
		let authRes;
		try {
			for (let attempt = 1; attempt <= maxAttempts; attempt++) {
				authRes = await sriAuthorization(ret.access_key, env);
				if (authRes.estado === 'AUTORIZADO' || authRes.estado === 'NO AUTORIZADO') break;
				if (attempt < maxAttempts) await sleep(2000);
			}
		} catch (e: any) {
			if (e instanceof SriCommunicationError) {
				const msg = [{ identificador: 'COM', mensaje: e.message, tipo: 'ERROR' }];
				await this.retentionRepo.update(
					{ id, company: { id: companyId } },
					{ sri_status: 'COMMUNICATION_ERROR', sri_messages: msg, sri_last_checked_at: new Date() },
				);
				await this.sriLogService?.record({
					companyId,
					documentType: 'RETENTION',
					documentId: id,
					previousStatus: prevStatus,
					newStatus: 'COMMUNICATION_ERROR',
					sriMessage: e.message,
					source: 'USER',
				});
				return this.buildSriResult(id, 'COMMUNICATION_ERROR', e.message, msg);
			}
			throw new BadRequestException(e?.message || 'No se pudo consultar la autorización en el SRI.');
		}

		if (authRes.estado === 'AUTORIZADO') {
			const authDate = authRes.fechaAutorizacion ? new Date(authRes.fechaAutorizacion) : new Date();
			await this.retentionRepo.update(
				{ id, company: { id: companyId } },
				{
					status: 'AUTHORIZED',
					sri_status: 'AUTHORIZED',
					sri_authorization_number: authRes.numeroAutorizacion || ret.access_key,
					sri_authorization_date: authDate,
					sri_messages: authRes.mensajes || [],
					sri_response_xml: authRes.rawXml || null,
					sri_last_checked_at: new Date(),
				},
			);
			await this.sriLogService?.record({
				companyId,
				documentType: 'RETENTION',
				documentId: id,
				previousStatus: prevStatus,
				newStatus: 'AUTHORIZED',
				sriMessage: 'Comprobante de retención autorizado por el SRI.',
				source: 'USER',
			});
			this.voucherMailService?.scheduleAutoEmail('RETENTION', id, companyId);
			return this.buildSriResult(
				id,
				'AUTHORIZED',
				'Comprobante de retención autorizado por el SRI.',
				authRes.mensajes || [],
				authRes.numeroAutorizacion || ret.access_key,
				authDate,
			);
		}

		if (authRes.estado === 'NO AUTORIZADO') {
			await this.retentionRepo.update(
				{ id, company: { id: companyId } },
				{
					sri_status: 'NOT_AUTHORIZED',
					sri_messages: authRes.mensajes || [],
					sri_response_xml: authRes.rawXml || null,
					sri_last_checked_at: new Date(),
				},
			);
			await this.sriLogService?.record({
				companyId,
				documentType: 'RETENTION',
				documentId: id,
				previousStatus: prevStatus,
				newStatus: 'NOT_AUTHORIZED',
				sriMessage: authRes.mensajes?.[0]?.mensaje || 'No autorizado por el SRI.',
				source: 'USER',
			});
			return this.buildSriResult(
				id,
				'NOT_AUTHORIZED',
				'El SRI no autorizó el comprobante de retención.',
				authRes.mensajes || [],
			);
		}

		await this.retentionRepo.update(
			{ id },
			{
				sri_status: 'IN_PROCESS',
				sri_messages: authRes.mensajes || [],
				sri_response_xml: authRes.rawXml || null,
			},
		);
		return this.buildSriResult(
			id,
			'IN_PROCESS',
			'El comprobante sigue en procesamiento en el SRI.',
			authRes.mensajes || [],
		);
	}

	async getSignedXml(id: number, companyId: number) {
		const ret = await this.retentionRepo
			.createQueryBuilder('r')
			.select(['r.id', 'r.retention_number', 'r.access_key', 'r.signed_xml', 'r.sri_response_xml'])
			.where('r.id = :id AND r.company_id = :companyId AND r.deleted = false', { id, companyId })
			.getOne();
		if (!ret) throw new NotFoundException('Comprobante de retención no encontrado.');
		const xml = ret.sri_response_xml || ret.signed_xml;
		if (!xml) {
			throw new BadRequestException('Este comprobante de retención aún no tiene XML firmado.');
		}
		return {
			file_name: `${ret.access_key || ret.retention_number}.xml`,
			xml,
		};
	}

	async cancel(id: number, companyId: number) {
		const ret = await this.findById(id, companyId);
		if (ret.status === 'CANCELED') {
			throw new BadRequestException('El comprobante de retención ya está anulado.');
		}
		await this.retentionRepo.update({ id }, { status: 'CANCELED' });
		return this.findById(id, companyId);
	}
}
