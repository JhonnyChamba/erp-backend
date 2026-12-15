import { Injectable, NotFoundException, BadRequestException, Optional } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { randomInt } from 'crypto';
import {
	PurchaseLiquidationOrmEntity,
	PurchaseLiquidationDetailOrmEntity,
} from '../infrastructure/persistence/purchase-liquidation.orm-entity';
import { BranchCompanyOrmEntity } from 'src/modules/branch-company/infrastructure/persistence/branch-company.orm-entity';
import { CompanyOrmEntity } from 'src/modules/company/infrastructure/persistence/company.orm-entity';
import { CreatePurchaseLiquidationDto } from './dto/create-purchase-liquidation.dto';
import { decryptSecret } from 'src/common/crypto/secret-crypto';
import { buildPurchaseLiquidationXml, isSupportedIvaRate, todayInEcuador } from './sri-xml.builder';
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

const LIQUIDATION_SEQUENCE_TYPE = 'LIQUIDACIONES DE COMPRA';

@Injectable()
export class PurchaseLiquidationService {
	constructor(
		@InjectRepository(PurchaseLiquidationOrmEntity)
		private readonly liquidationRepo: Repository<PurchaseLiquidationOrmEntity>,
		@InjectRepository(PurchaseLiquidationDetailOrmEntity)
		private readonly detailRepo: Repository<PurchaseLiquidationDetailOrmEntity>,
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
	 * Clave de acceso de 49 dígitos según especificación SRI Ecuador (codDoc = '03').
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
		const docType = '03';
		const cleanRuc = (ruc || '9999999999999').padStart(13, '0').slice(0, 13);
		const estab = establishment.padStart(3, '0').slice(0, 3);
		const ptoEmi = emissionPoint.padStart(3, '0').slice(0, 3);
		const seq = sequential.padStart(9, '0').slice(0, 9);
		const numericCode = String(randomInt(10000000, 100000000));
		const emissionType = '1';

		const key48 = `${ddmmyyyy}${docType}${cleanRuc}${environment}${estab}${ptoEmi}${seq}${numericCode}${emissionType}`;
		let factor = 2;
		let sum = 0;
		for (let i = key48.length - 1; i >= 0; i--) {
			sum += parseInt(key48[i], 10) * factor;
			factor = factor === 7 ? 2 : factor + 1;
		}
		const mod = sum % 11;
		let checkDigit = 11 - mod;
		if (checkDigit === 11) checkDigit = 0;
		if (checkDigit === 10) checkDigit = 1;
		return `${key48}${checkDigit}`;
	}

	private async resolveNextSequential(
		manager: EntityManager,
		companyId: number,
		branchId: number | null,
		establishment: string,
		emissionPoint: string,
	): Promise<{ sequential: string; sequenceId: number | null }> {
		if (branchId) {
			const seqRow = await manager.query(
				`SELECT s.id, s.next_sequential
				 FROM tab_emission_point_sequence s
				 INNER JOIN tab_emission_point ep ON ep.id = s.emission_point_id
				 WHERE ep.company_id = $1
				   AND ep.branch_id = $2
				   AND ep.serie = $3
				   AND (s.document_code = '03' OR UPPER(s.document_type) LIKE '%LIQUIDACION%')
				   AND ep.enabled = true AND ep.deleted = false
				 LIMIT 1 FOR UPDATE OF s`,
				[companyId, branchId, emissionPoint],
			);
			if (seqRow && seqRow.length > 0) {
				const row = seqRow[0];
				const nextNum = Number(row.next_sequential || 1);
				return { sequential: String(nextNum).padStart(9, '0'), sequenceId: row.id };
			}
		}

		const lastRes = await manager.query(
			`SELECT MAX(CAST(sequential AS INTEGER)) AS max_seq
			 FROM tab_purchase_liquidation
			 WHERE company_id = $1 AND establishment = $2 AND emission_point = $3 AND deleted = false`,
			[companyId, establishment, emissionPoint],
		);
		const maxSeq = Number(lastRes?.[0]?.max_seq || 0);
		return { sequential: String(maxSeq + 1).padStart(9, '0'), sequenceId: null };
	}

	async getNextSequentialPreview(companyId: number, branchId?: number, emissionPoint = '001') {
		let establishment = '001';
		if (branchId) {
			const branch = await this.dataSource.getRepository(BranchCompanyOrmEntity).findOne({
				where: { id: branchId, company: { id: companyId } },
			});
			if (branch?.code) establishment = branch.code.padStart(3, '0').slice(0, 3);
		}
		const ep = (emissionPoint || '001').padStart(3, '0').slice(0, 3);
		const { sequential } = await this.resolveNextSequential(this.dataSource.manager, companyId, branchId || null, establishment, ep);
		return {
			establishment,
			emission_point: ep,
			sequential,
			next_number: `${establishment}-${ep}-${sequential}`,
		};
	}

	async list(companyId: number, params?: { branchId?: number; search?: string }) {
		const qb = this.liquidationRepo
			.createQueryBuilder('l')
			.leftJoinAndSelect('l.details', 'd')
			.where('l.company_id = :companyId AND l.deleted = false', { companyId });

		if (params?.branchId) {
			qb.andWhere('l.branch_id = :branchId', { branchId: params.branchId });
		}
		if (params?.search?.trim()) {
			const q = `%${params.search.trim().toLowerCase()}%`;
			qb.andWhere(
				'(LOWER(l.liquidation_number) LIKE :q OR LOWER(l.provider_name) LIKE :q OR LOWER(l.provider_id_number) LIKE :q)',
				{ q },
			);
		}
		qb.orderBy('l.id', 'DESC');
		return qb.getMany();
	}

	async findById(id: number, companyId: number) {
		const liq = await this.liquidationRepo.findOne({
			where: { id, company_id: companyId, deleted: false },
			relations: ['details'],
		});
		if (!liq) throw new NotFoundException('Liquidación de compra no encontrada.');
		return liq;
	}

	async create(companyId: number, userId: number, dto: CreatePurchaseLiquidationDto, idempotencyKey?: string) {
		if (!dto.details || dto.details.length === 0) {
			throw new BadRequestException('Debe agregar al menos un detalle en la liquidación de compra.');
		}

		const resolvedKey = (idempotencyKey || (dto as any).idempotency_key || '').trim() || undefined;
		if (resolvedKey) {
			const existing = await this.liquidationRepo.findOne({
				where: { company_id: companyId, idempotency_key: resolvedKey, deleted: false },
				relations: ['details'],
			});
			if (existing) {
				return existing;
			}
		}
		const company = await this.companyRepo.findOne({ where: { id: companyId } });
		if (!company) throw new NotFoundException('Empresa no encontrada.');

		const saved = await this.dataSource.transaction(async (manager) => {
			let branch: BranchCompanyOrmEntity | null = null;
			if (dto.branch_id) {
				branch = await manager.findOne(BranchCompanyOrmEntity, {
					where: { id: dto.branch_id, company: { id: companyId }, deleted: false },
				});
			}
			const establishment = (branch?.code || '001').padStart(3, '0').slice(0, 3);
			const emissionPoint = (dto.emission_point || branch?.emission_point || '001').padStart(3, '0').slice(0, 3);

			const { sequential, sequenceId } = await this.resolveNextSequential(
				manager,
				companyId,
				branch?.id || null,
				establishment,
				emissionPoint,
			);
			const liquidationNumber = `${establishment}-${emissionPoint}-${sequential}`;
			const issueDate = (dto.issue_date || todayInEcuador()).slice(0, 10);
			const env: SriEnvironment = company.sri_environment === '2' ? '2' : '1';
			const accessKey = this.generateSRIAccessKey(
				issueDate,
				company.ruc,
				establishment,
				emissionPoint,
				sequential,
				env,
			);

			let subtotalZero = 0;
			let subtotalTaxable = 0;
			let discountTotal = 0;
			let taxTotal = 0;

			const detailEntities = dto.details.map((item) => {
				const qty = Number(item.quantity);
				const price = Number(item.unit_price);
				const disc = Number(item.discount || 0);
				const rate = Number(item.tax_rate ?? 0);
				if (!isSupportedIvaRate(rate)) {
					throw new BadRequestException(`Tarifa de IVA ${rate}% no soportada por el SRI.`);
				}
				const sub = Number(Math.max(0, qty * price - disc).toFixed(2));
				const taxVal = Number(((sub * rate) / 100).toFixed(2));
				const lineTotal = Number((sub + taxVal).toFixed(2));

				discountTotal += disc;
				if (rate > 0) subtotalTaxable += sub;
				else subtotalZero += sub;
				taxTotal += taxVal;

				return manager.create(PurchaseLiquidationDetailOrmEntity, {
					code: item.code?.trim() || null,
					description: item.description.trim(),
					quantity: qty,
					unit_price: price,
					discount: disc,
					tax_rate: rate,
					tax_value: taxVal,
					subtotal: sub,
					total: lineTotal,
				});
			});

			const subtotal = Number((subtotalZero + subtotalTaxable).toFixed(2));
			const total = Number((subtotal + taxTotal).toFixed(2));

			const entity = manager.create(PurchaseLiquidationOrmEntity, {
				company_id: companyId,
				provider_id: dto.provider_id || null,
				branch_id: branch?.id || null,
				branch_address: branch?.address || company.address_matriz || null,
				logo_url: branch?.logo_url || company.logo_url || null,
				establishment,
				emission_point: emissionPoint,
				sequential,
				liquidation_number: liquidationNumber,
				issue_date: issueDate,
				provider_id_type: dto.provider_id_type || (dto.provider_id_number.length === 13 ? '04' : '05'),
				provider_id_number: dto.provider_id_number.trim(),
				provider_name: dto.provider_name.trim(),
				provider_address: dto.provider_address?.trim() || null,
				provider_email: dto.provider_email?.trim() || null,
				provider_phone: dto.provider_phone?.trim() || null,
				payment_method: dto.payment_method || '01',
				subtotal_zero_tax: Number(subtotalZero.toFixed(2)),
				subtotal_taxable: Number(subtotalTaxable.toFixed(2)),
				subtotal,
				discount_total: Number(discountTotal.toFixed(2)),
				tax_total: Number(taxTotal.toFixed(2)),
				total,
				access_key: accessKey,
				status: 'ISSUED',
				notes: dto.notes?.trim() || null,
				created_by: userId || null,
				details: detailEntities,
			});

			const created = await manager.save(PurchaseLiquidationOrmEntity, entity);
			if (sequenceId) {
				await manager.query(
					`UPDATE tab_emission_point_sequence SET next_sequential = next_sequential + 1, document_type = COALESCE(document_type, $2) WHERE id = $1`,
					[sequenceId, LIQUIDATION_SEQUENCE_TYPE],
				);
			}
			return created;
		});

		if (resolvedKey) {
			await this.liquidationRepo.update({ id: saved.id }, { idempotency_key: resolvedKey });
		}
		await this.sriLogService?.record({
			companyId,
			documentType: 'PURCHASE_LIQUIDATION',
			documentId: saved.id,
			previousStatus: null,
			newStatus: saved.sri_status || 'NOT_SENT',
			sriMessage: 'Liquidación de compra creada en el sistema.',
			source: 'USER',
		});

		if (company.auto_send_sri) {
			try {
				await this.sendToSri(saved.id, companyId);
			} catch {
				// El usuario puede reintentar manualmente desde la vista
			}
		}

		return this.findById(saved.id, companyId);
	}

	private buildSriResult(
		id: number,
		sriStatus: string,
		message: string,
		sriMessages: SriMessage[] = [],
		authorizationNumber?: string | null,
		authorizationDate?: Date | null,
	) {
		return {
			success: sriStatus === 'AUTHORIZED',
			id,
			status: sriStatus === 'AUTHORIZED' ? 'AUTHORIZED' : 'ISSUED',
			sri_status: sriStatus,
			message,
			authorizationNumber: authorizationNumber || null,
			authorizationDate: authorizationDate || null,
			sriMessages,
		};
	}

	async sendToSri(id: number, companyId: number) {
		const liq = await this.findById(id, companyId);
		if (liq.status === 'CANCELED') {
			throw new BadRequestException('No se puede enviar al SRI una liquidación anulada.');
		}
		if (liq.sri_status === 'AUTHORIZED') {
			return this.buildSriResult(
				id,
				'AUTHORIZED',
				'Esta liquidación de compra ya está autorizada por el SRI.',
				liq.sri_messages || [],
				liq.sri_authorization_number,
				liq.sri_authorization_date,
			);
		}
		const company = await this.companyRepo
			.createQueryBuilder('c')
			.addSelect(['c.cert_p12_base64', 'c.cert_password_enc'])
			.where('c.id = :companyId', { companyId })
			.getOne();
		if (!company) throw new NotFoundException('Empresa no encontrada.');
		if (!company.cert_p12_base64 || !company.cert_password_enc) {
			throw new BadRequestException('La empresa no tiene configurada la firma electrónica (.p12) en Configuración > Empresas.');
		}

		const p12Pass = decryptSecret(company.cert_password_enc);
		const p12 = loadP12(company.cert_p12_base64, p12Pass);
		const rawXml = buildPurchaseLiquidationXml(liq as any, liq.details || [], company);
		const signedXml = signXadesBes(rawXml, p12);

		await this.liquidationRepo.update(
			{ id },
			{ signed_xml: signedXml, signed_at: new Date(), sign_status: 'SIGNED', sri_sent_at: new Date() },
		);

		const env: SriEnvironment = company.sri_environment === '2' ? '2' : '1';
		const prevStatus = liq.sri_status || 'NOT_SENT';
		let receptionRes;
		try {
			receptionRes = await sriReception(signedXml, env);
		} catch (e: any) {
			if (e instanceof SriCommunicationError) {
				const msg = [{ identificador: 'COM', mensaje: e.message, tipo: 'ERROR' }];
				await this.liquidationRepo.update(
					{ id, company_id: companyId },
					{ sri_status: 'COMMUNICATION_ERROR', sri_messages: msg as any[], sri_last_checked_at: new Date() },
				);
				await this.sriLogService?.record({
					companyId,
					documentType: 'PURCHASE_LIQUIDATION',
					documentId: id,
					previousStatus: prevStatus,
					newStatus: 'COMMUNICATION_ERROR',
					sriMessage: e.message,
					source: 'USER',
				});
				return this.buildSriResult(id, 'COMMUNICATION_ERROR', e.message, msg);
			}
			throw new BadRequestException(e?.message || 'No se pudo enviar la liquidación de compra al SRI.');
		}

		if (receptionRes.estado === 'DEVUELTA') {
			const messages = receptionRes.mensajes || [];
			if (isAlreadyRegisteredAccessKeyError(messages)) {
				await this.liquidationRepo.update(
					{ id, company_id: companyId },
					{ sri_status: 'IN_PROCESS' },
				);
				return this.checkSriAuthorization(id, companyId, 2);
			}
			await this.liquidationRepo.update(
				{ id, company_id: companyId },
				{ sri_status: 'RETURNED', sri_messages: messages as any[], sri_response_xml: receptionRes.rawXml || null },
			);
			await this.sriLogService?.record({
				companyId,
				documentType: 'PURCHASE_LIQUIDATION',
				documentId: id,
				previousStatus: prevStatus,
				newStatus: 'RETURNED',
				sriMessage: messages?.[0]?.mensaje || 'Comprobante devuelto por el SRI.',
				source: 'USER',
			});
			return this.buildSriResult(
				id,
				'RETURNED',
				messages?.[0]?.mensaje || 'Comprobante devuelto por el SRI.',
				messages,
			);
		}

		await this.liquidationRepo.update(
			{ id, company_id: companyId },
			{ sri_status: 'IN_PROCESS', sri_messages: (receptionRes.mensajes || []) as any[], sri_response_xml: receptionRes.rawXml || null },
		);
		await this.sriLogService?.record({
			companyId,
			documentType: 'PURCHASE_LIQUIDATION',
			documentId: id,
			previousStatus: prevStatus,
			newStatus: 'IN_PROCESS',
			sriMessage: 'Liquidación recibida por el SRI.',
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
		const liq = await this.findById(id, companyId);
		if (!liq.access_key) {
			throw new BadRequestException('La liquidación de compra no tiene clave de acceso.');
		}
		if (liq.sri_status === 'AUTHORIZED') {
			return this.buildSriResult(
				id,
				'AUTHORIZED',
				'Esta liquidación de compra ya está autorizada por el SRI.',
				liq.sri_messages || [],
				liq.sri_authorization_number,
				liq.sri_authorization_date,
			);
		}

		const company = await this.companyRepo.findOne({ where: { id: companyId } });
		const env: SriEnvironment = company?.sri_environment === '2' ? '2' : '1';

		const prevStatus = liq.sri_status || 'NOT_SENT';
		let authRes;
		try {
			for (let attempt = 1; attempt <= maxAttempts; attempt++) {
				authRes = await sriAuthorization(liq.access_key, env);
				if (authRes.estado === 'AUTORIZADO' || authRes.estado === 'NO AUTORIZADO') break;
				if (attempt < maxAttempts) await sleep(2000);
			}
		} catch (e: any) {
			if (e instanceof SriCommunicationError) {
				const msg = [{ identificador: 'COM', mensaje: e.message, tipo: 'ERROR' }];
				await this.liquidationRepo.update(
					{ id, company_id: companyId },
					{ sri_status: 'COMMUNICATION_ERROR', sri_messages: msg as any[], sri_last_checked_at: new Date() },
				);
				await this.sriLogService?.record({
					companyId,
					documentType: 'PURCHASE_LIQUIDATION',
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
			await this.liquidationRepo.update(
				{ id, company_id: companyId },
				{
					status: 'AUTHORIZED',
					sri_status: 'AUTHORIZED',
					sri_authorization_number: authRes.numeroAutorizacion || liq.access_key,
					sri_authorization_date: authDate,
					sri_messages: authRes.mensajes || [],
					sri_response_xml: authRes.rawXml || null,
					sri_last_checked_at: new Date(),
				},
			);
			await this.sriLogService?.record({
				companyId,
				documentType: 'PURCHASE_LIQUIDATION',
				documentId: id,
				previousStatus: prevStatus,
				newStatus: 'AUTHORIZED',
				sriMessage: 'Liquidación de compra autorizada por el SRI.',
				source: 'USER',
			});
			this.voucherMailService?.scheduleAutoEmail('PURCHASE_LIQUIDATION', id, companyId);
			return this.buildSriResult(
				id,
				'AUTHORIZED',
				'Liquidación de compra autorizada por el SRI.',
				authRes.mensajes || [],
				authRes.numeroAutorizacion || liq.access_key,
				authDate,
			);
		}

		if (authRes.estado === 'NO AUTORIZADO') {
			await this.liquidationRepo.update(
				{ id, company_id: companyId },
				{
					sri_status: 'NOT_AUTHORIZED',
					sri_messages: authRes.mensajes || [],
					sri_response_xml: authRes.rawXml || null,
					sri_last_checked_at: new Date(),
				},
			);
			await this.sriLogService?.record({
				companyId,
				documentType: 'PURCHASE_LIQUIDATION',
				documentId: id,
				previousStatus: prevStatus,
				newStatus: 'NOT_AUTHORIZED',
				sriMessage: authRes.mensajes?.[0]?.mensaje || 'No autorizado por el SRI.',
				source: 'USER',
			});
			return this.buildSriResult(
				id,
				'NOT_AUTHORIZED',
				'El SRI no autorizó la liquidación de compra.',
				authRes.mensajes || [],
			);
		}

		await this.liquidationRepo.update(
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
			'La liquidación sigue en procesamiento en el SRI.',
			authRes.mensajes || [],
		);
	}

	async getSignedXml(id: number, companyId: number) {
		const liq = await this.liquidationRepo
			.createQueryBuilder('l')
			.select(['l.id', 'l.liquidation_number', 'l.access_key', 'l.signed_xml', 'l.sri_response_xml'])
			.where('l.id = :id AND l.company_id = :companyId AND l.deleted = false', { id, companyId })
			.getOne();
		if (!liq) throw new NotFoundException('Liquidación de compra no encontrada.');
		const xml = liq.sri_response_xml || liq.signed_xml;
		if (!xml) {
			throw new BadRequestException('Esta liquidación de compra aún no tiene XML firmado.');
		}
		return {
			file_name: `${liq.access_key || liq.liquidation_number}.xml`,
			xml,
		};
	}

	async cancel(id: number, companyId: number) {
		const liq = await this.findById(id, companyId);
		if (liq.status === 'CANCELED') {
			throw new BadRequestException('La liquidación de compra ya está anulada.');
		}
		await this.liquidationRepo.update({ id }, { status: 'CANCELED' });
		return this.findById(id, companyId);
	}
}
