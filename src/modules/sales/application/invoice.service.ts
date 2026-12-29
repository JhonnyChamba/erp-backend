import { Injectable, NotFoundException, BadRequestException, Optional } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import {
	InvoiceDetailOrmEntity,
	InvoiceDetailTaxOrmEntity,
	InvoiceOrmEntity,
	InvoiceTaxOrmEntity,
} from '../infrastructure/persistence/invoice.orm-entity';
import { CreditNoteOrmEntity } from '../infrastructure/persistence/credit-note.orm-entity';
import { CreateInvoiceDto } from './dto/create-invoice.dto';
import {
	InventoryItemOrmEntity,
	InventoryMovementOrmEntity,
	InventoryWarehouseOrmEntity,
} from 'src/modules/inventory/infrastructure/persistence/inventory.orm-entity';
import { InventoryService } from 'src/modules/inventory/application/inventory.service';
import { BranchCompanyOrmEntity } from 'src/modules/branch-company/infrastructure/persistence/branch-company.orm-entity';
import { CompanyOrmEntity } from 'src/modules/company/infrastructure/persistence/company.orm-entity';
import { buildInvoiceXml, todayInEcuador } from './sri-xml.builder';
import { calculateInvoiceTaxes } from './tax-calculation.util';
import {
	CONSUMIDOR_FINAL_MAX_TOTAL,
	isValidEmailFormat,
	SRI_PAYMENT_METHODS,
	validateSriBuyerIdentification,
} from 'src/common/utils/ecuador-id.util';
import { TaxService } from 'src/modules/configuration/application/tax.service';
import { sleep, SriCommunicationError, SriMessage } from './sri-client';
import { generateSriAccessKey } from './sri-access-key.util';
import { commitCorrelativeSequential, reserveNextCorrelativeSequential } from './sri-sequential.helper';
import { SriDocumentLogService } from './sri-document-log.service';
import { VoucherMailService } from 'src/modules/mail/voucher-mail.service';
import { SriDocumentFlowService } from './sri-document-flow.service';

export interface EmitInvoiceMessage {
	identifier: string;
	message: string;
	type?: string;
}

export interface EmitInvoiceResult {
	invoice_id: number;
	access_key: string;
	document_number: string;
	status: 'AUTHORIZED' | 'IN_PROCESS' | 'REJECTED' | 'ERROR';
	stage: 'CREATED' | 'SIGNED' | 'SENT' | 'CHECKED';
	authorization_number?: string;
	authorization_date?: string;
	messages: EmitInvoiceMessage[];
	retryable: boolean;
}

@Injectable()
export class InvoiceService {
	constructor(
		@InjectRepository(InvoiceOrmEntity)
		private readonly invoiceRepo: Repository<InvoiceOrmEntity>,
		@InjectRepository(InvoiceDetailOrmEntity)
		private readonly detailRepo: Repository<InvoiceDetailOrmEntity>,
		@InjectRepository(InventoryItemOrmEntity)
		private readonly inventoryItemRepo: Repository<InventoryItemOrmEntity>,
		@InjectRepository(CompanyOrmEntity)
		private readonly companyRepo: Repository<CompanyOrmEntity>,
		private readonly inventoryService: InventoryService,
		private readonly sriDocumentFlow: SriDocumentFlowService,
		private readonly taxService: TaxService,
		@InjectDataSource()
		private readonly dataSource: DataSource,
		@Optional()
		private readonly sriLogService?: SriDocumentLogService,
		@Optional()
		private readonly voucherMailService?: VoucherMailService,
	) {}

	private async getNextSequential(
		manager: EntityManager,
		companyId: number,
		branchId: number,
		establishment: string,
		emissionPoint: string,
	): Promise<string> {
		return reserveNextCorrelativeSequential(manager, {
			companyId,
			branchId,
			establishment,
			emissionPoint,
			documentType: 'FACTURAS',
			entityClass: InvoiceOrmEntity,
		});
	}

	async create(dto: CreateInvoiceDto, companyId: number, userId?: number, idempotencyKey?: string) {
		if (!dto.details || dto.details.length === 0) {
			throw new BadRequestException('La factura debe tener al menos un ítem o servicio en el detalle.');
		}

		const idValidation = validateSriBuyerIdentification(dto.customer_id_type, dto.customer_id_number);
		if (!idValidation.valid) {
			throw new BadRequestException(idValidation.message);
		}
		dto.customer_id_number = idValidation.normalized;

		if (dto.customer_email && dto.customer_email.trim() !== '' && !isValidEmailFormat(dto.customer_email)) {
			throw new BadRequestException('El correo electrónico del cliente no tiene un formato válido.');
		}

		if (
			dto.payment_method !== undefined &&
			dto.payment_method !== null &&
			String(dto.payment_method).trim() !== '' &&
			!SRI_PAYMENT_METHODS.includes(String(dto.payment_method).trim() as (typeof SRI_PAYMENT_METHODS)[number])
		) {
			throw new BadRequestException(
				'La forma de pago no pertenece al catálogo vigente del SRI (01, 15, 16, 17, 18, 19, 20, 21).',
			);
		}

		const resolvedKey = (idempotencyKey || (dto as any).idempotency_key || '').trim() || undefined;
		if (resolvedKey) {
			const existing = await this.invoiceRepo.findOne({
				where: { company: { id: companyId }, idempotency_key: resolvedKey, deleted: false },
				relations: ['details', 'details.taxes', 'taxes'],
			});
			if (existing) {
				return existing;
			}
		}

		// Todo en una transacción: numeración, factura y descuento de stock se confirman o se revierten juntos.
		const saved = await this.dataSource.transaction((manager) =>
			this.createInTransaction(manager, dto, companyId, userId, resolvedKey),
		);

		await this.sriLogService?.record({
			companyId,
			documentType: 'INVOICE',
			documentId: saved.id,
			previousStatus: null,
			newStatus: saved.sri_status || 'NOT_SENT',
			sriMessage: 'Comprobante creado en el sistema.',
			source: 'USER',
		});

		// Si la empresa tiene habilitado el envío automático al SRI, firmar y enviar de inmediato
		try {
			const company = await this.companyRepo.findOne({ where: { id: companyId }, select: ['id', 'auto_send_sri'] });
			if (company?.auto_send_sri) {
				try {
					const sriResult = await this.sendToSri(saved.id, companyId);
					return {
						...saved,
						sri_result: sriResult,
					};
				} catch (err: any) {
					const errorMsg = err?.message || 'Error inesperado al enviar comprobante al SRI.';
					const fallbackMessages = [{ identificador: 'ERR-ENVIO', mensaje: errorMsg, tipo: 'ERROR' }];
					// Si la recepción ya respondió RECIBIDA (o el SRI ya resolvió), ese estado no se pisa con RETURNED.
					const current = await this.invoiceRepo.findOne({
						where: { id: saved.id, company: { id: companyId } },
						select: ['id', 'sri_status', 'sri_messages'],
					});
					const currentStatus = current?.sri_status || 'NOT_SENT';
					if (currentStatus === 'IN_PROCESS' || currentStatus === 'AUTHORIZED' || currentStatus === 'NOT_AUTHORIZED') {
						return {
							...saved,
							sri_result: {
								...this.buildSriResult(saved.id, currentStatus, current?.sri_messages || []),
								error: errorMsg,
							},
						};
					}
					await this.invoiceRepo.update(
						{ id: saved.id },
						{ sri_status: 'RETURNED', sri_messages: fallbackMessages },
					);
					return {
						...saved,
						sri_result: {
							id: saved.id,
							success: false,
							status: 'RETURNED',
							sri_status: 'RETURNED',
							sri_authorization_number: null,
							sri_authorization_date: null,
							sri_messages: fallbackMessages,
							error: errorMsg,
						},
					};
				}
			}
		} catch (compErr) {
			console.error('Error verificando envío automático al SRI:', compErr);
		}

		return saved;
	}

	private async createInTransaction(
		manager: EntityManager,
		dto: CreateInvoiceDto,
		companyId: number,
		userId?: number,
		idempotencyKey?: string,
	) {
		const invoiceRepo = manager.getRepository(InvoiceOrmEntity);
		const detailRepo = manager.getRepository(InvoiceDetailOrmEntity);
		const detailTaxRepo = manager.getRepository(InvoiceDetailTaxOrmEntity);
		const headerTaxRepo = manager.getRepository(InvoiceTaxOrmEntity);

		// Bloquea la fila de la empresa: serializa la emisión de facturas de una misma empresa (evita secuenciales repetidos).
		await manager.query('SELECT id FROM tab_company WHERE id = $1 FOR UPDATE', [companyId]);

		// Obtener datos de la empresa emisora (RUC, ambiente y serie por defecto)
		const company = await manager.getRepository(CompanyOrmEntity).findOne({ where: { id: companyId } });
		if (!company) throw new NotFoundException('Empresa no encontrada.');
		if (!company.ruc || !/^[0-9]{13}$/.test(company.ruc.trim())) {
			throw new BadRequestException('La empresa emisora no tiene un RUC válido de 13 dígitos. Configúralo antes de facturar.');
		}
		// Toda factura pertenece a una empresa y a una sucursal: la sucursal define el establecimiento, el punto de emisión
		// por defecto y la dirección del establecimiento que se envía al SRI.
		const branch = await manager.getRepository(BranchCompanyOrmEntity).findOne({ where: { id: dto.branchId, company: { id: companyId }, deleted: false } });
		if (!branch) throw new BadRequestException('La sucursal indicada no existe en esta empresa.');
		if (!branch.enabled) throw new BadRequestException(`La sucursal ${branch.code} - ${branch.name} está deshabilitada.`);
		const establishment = branch.code.padStart(3, '0');
		const emissionPoint = (dto.emission_point || branch.emission_point || '001').padStart(3, '0');
		if (!/^[0-9]{3}$/.test(establishment) || !/^[0-9]{3}$/.test(emissionPoint)) {
			throw new BadRequestException('El establecimiento y el punto de emisión deben tener 3 dígitos (corrige el código de la sucursal).');
		}
		const sequential = await this.getNextSequential(manager, companyId, branch.id, establishment, emissionPoint);
		const invoiceNumber = `${establishment}-${emissionPoint}-${sequential}`;

		const issueDate = dto.issue_date || todayInEcuador();
		const companyRuc = company.ruc.trim();

		const accessKey = generateSriAccessKey({
			issueDate,
			docType: '01',
			ruc: companyRuc,
			establishment,
			emissionPoint,
			sequential,
			environment: company.sri_environment || '1',
		});

		// Resolver bodega predeterminada de despacho para la factura
		let headerWarehouseId = dto.warehouse_id ?? dto.warehouseId;
		if (!headerWarehouseId) {
			const activeWhs = await manager.getRepository(InventoryWarehouseOrmEntity).find({
				where: { company: { id: companyId }, deleted: false, enabled: true },
				order: { is_default: 'DESC', id: 'ASC' },
			});
			if (activeWhs.length > 0) {
				headerWarehouseId = activeWhs[0].id;
			}
		}

		// Validar impuestos contra la configuración general global (tab_taxes) y preparar cálculo único
		const allRequestedTaxIds = Array.from(
			new Set(dto.details.flatMap((d) => (Array.isArray(d.tax_ids) ? d.tax_ids.map(Number) : []))),
		);
		if (allRequestedTaxIds.length === 0) {
			throw new BadRequestException('Cada línea de la factura debe tener al menos un impuesto de tab_taxes.');
		}
		const catalogRows = await this.taxService.findEnabledByIds(allRequestedTaxIds);
		const catalogById = new Map(catalogRows.map((c) => [c.id, c]));

		const calculationInputs = dto.details.map((d) => {
			const qty = Number(d.quantity);
			const unitPrice = Number(d.unit_price || 0);
			const discount = Number(d.discount || 0);

			if (!Number.isFinite(qty) || qty <= 0) {
				throw new BadRequestException(`La cantidad de "${d.description}" debe ser mayor a 0.`);
			}
			if (!Number.isFinite(unitPrice) || unitPrice < 0) {
				throw new BadRequestException(`El precio unitario de "${d.description}" no puede ser negativo.`);
			}
			if (!Number.isFinite(discount) || discount < 0) {
				throw new BadRequestException(`El descuento de "${d.description}" no puede ser negativo.`);
			}
			if (discount > qty * unitPrice + 1e-9) {
				throw new BadRequestException(`El descuento de "${d.description}" no puede superar el importe de la línea.`);
			}
			if (d.tax_units !== undefined && d.tax_units !== null && (!Number.isFinite(Number(d.tax_units)) || Number(d.tax_units) <= 0)) {
				throw new BadRequestException(`Las unidades tributables de "${d.description}" deben ser mayores a 0.`);
			}

			const ids = Array.isArray(d.tax_ids) ? d.tax_ids.map(Number) : [];
			if (ids.length === 0) {
				throw new BadRequestException(`La línea "${d.description}" debe tener al menos un impuesto.`);
			}
			if (new Set(ids).size !== ids.length) {
				throw new BadRequestException(`La línea "${d.description}" contiene impuestos repetidos.`);
			}

			const appliedTaxes = ids.map((id) => {
				const found = catalogById.get(id);
				if (!found) {
					throw new BadRequestException(`El impuesto ID ${id} en "${d.description}" no existe, está inactivo o fue eliminado.`);
				}
				return {
					id: found.id,
					type: found.type,
					sri_tax_code: found.sri_tax_code,
					sri_percentage_code: found.sri_percentage_code,
					description: found.description,
					percentage: Number(found.percentage),
					calculation_method: found.calculation_method,
					unit_amount: Number(found.unit_amount),
					base_type: found.base_type || 'MONETARY',
					applies_to_vat_base: Boolean(found.applies_to_vat_base),
					receives_prior_tax_base: Boolean(found.receives_prior_tax_base),
					calculation_order: Number(found.calculation_order),
				};
			});

			// Validar composición por sri_tax_code: exactamente un IVA ('2') y como máximo uno por cada otro sri_tax_code
			const countBySriTaxCode = new Map<string, number>();
			for (const t of appliedTaxes) {
				const code = String(t.sri_tax_code || '').trim();
				countBySriTaxCode.set(code, (countBySriTaxCode.get(code) || 0) + 1);
			}
			const vatCount = countBySriTaxCode.get('2') || 0;
			if (vatCount !== 1) {
				throw new BadRequestException(
					`La línea "${d.description}" debe tener exactamente un impuesto IVA (código SRI '2'); se encontraron ${vatCount}.`,
				);
			}
			for (const [sriCode, count] of countBySriTaxCode.entries()) {
				if (sriCode !== '2' && count > 1) {
					throw new BadRequestException(
						`La línea "${d.description}" solo puede incluir un impuesto por cada código SRI (código '${sriCode}' repetido ${count} veces).`,
					);
				}
			}

			return {
				quantity: qty,
				unit_price: unitPrice,
				discount,
				tax_units: d.tax_units !== undefined && d.tax_units !== null ? Number(d.tax_units) : null,
				applied_taxes: appliedTaxes,
			};
		});

		const taxCalc = calculateInvoiceTaxes(calculationInputs);
		if (String(dto.customer_id_type).trim() === '07' && Number(taxCalc.total) > CONSUMIDOR_FINAL_MAX_TOTAL) {
			throw new BadRequestException(
				`No se puede emitir factura a Consumidor Final (07) por un total mayor a $${CONSUMIDOR_FINAL_MAX_TOTAL.toFixed(2)} USD.`,
			);
		}

		let resolvedPayments: Array<{
			formaPago: string;
			total: number;
			plazo?: number;
			unidadTiempo?: string;
		}>;
		if (Array.isArray(dto.payments) && dto.payments.length > 0) {
			resolvedPayments = dto.payments.map((p, i) => {
				const formaPago = String(p.formaPago || '').trim();
				if (!SRI_PAYMENT_METHODS.includes(formaPago as (typeof SRI_PAYMENT_METHODS)[number])) {
					throw new BadRequestException(`La forma de pago #${i + 1} (${formaPago}) no pertenece al catálogo SRI.`);
				}
				const total = Number(p.total);
				if (!Number.isFinite(total) || total <= 0) {
					throw new BadRequestException(`El valor del pago #${i + 1} debe ser mayor a 0.`);
				}
				const plazo = p.plazo !== undefined && p.plazo !== null ? Number(p.plazo) : undefined;
				if (plazo !== undefined && (!Number.isFinite(plazo) || plazo < 0)) {
					throw new BadRequestException(`El plazo del pago #${i + 1} no puede ser negativo.`);
				}
				return {
					formaPago,
					total: Number(total.toFixed(2)),
					...(plazo !== undefined && plazo > 0
						? { plazo: Math.round(plazo), unidadTiempo: p.unidadTiempo || 'dias' }
						: {}),
				};
			});
			const paymentsSum = Number(
				resolvedPayments.reduce((acc, p) => acc + p.total, 0).toFixed(2),
			);
			const invoiceTotal = Number(Number(taxCalc.total).toFixed(2));
			if (Math.abs(paymentsSum - invoiceTotal) > 0.01) {
				throw new BadRequestException(
					`La suma de las formas de pago ($${paymentsSum.toFixed(2)}) debe ser igual al importe total de la factura ($${invoiceTotal.toFixed(2)}).`,
				);
			}
		} else {
			resolvedPayments = [
				{
					formaPago: dto.payment_method || '01',
					total: Number(Number(taxCalc.total).toFixed(2)),
				},
			];
		}
		const detailEntities: InvoiceDetailOrmEntity[] = [];

		for (let idx = 0; idx < dto.details.length; idx++) {
			const d = dto.details[idx];
			const calcLine = taxCalc.lines[idx];
			const qty = Number(d.quantity);
			const unitPrice = Number(d.unit_price || 0);
			const discount = Number(d.discount || 0);
			const itemType = d.item_type || 'PRODUCT';
			const detailWarehouseId = d.warehouse_id ?? d.warehouseId ?? headerWarehouseId;

			const detail = detailRepo.create({
				item_type: itemType,
				item_id: d.item_id,
				warehouse_id: detailWarehouseId || null,
				code: d.code || '',
				description: d.description,
				quantity: qty,
				unit_price: unitPrice,
				discount,
				tax_units: d.tax_units !== undefined && d.tax_units !== null ? Number(d.tax_units) : null,
				subtotal: calcLine.subtotal,
				total: calcLine.total,
			});
			detailEntities.push(detail);

			// Si es un artículo físico (PRODUCT o ITEM), registrar la salida con InventoryService
			const isPhysical = itemType === 'PRODUCT' || itemType === 'ITEM';
			if (isPhysical && d.item_id) {
				if (!detailWarehouseId) {
					throw new BadRequestException(
						`El producto "${d.description}" requiere una bodega de despacho asignada para controlar inventario.`,
					);
				}
				await this.inventoryService.registerExit(
					{
						companyId,
						warehouseId: detailWarehouseId,
						productId: d.item_id,
						quantity: qty,
						movementReason: 'SALE',
						collectionOriginName: 'INVOICE',
						collectionOriginDocument: invoiceNumber,
						createdUserId: userId,
					},
					manager,
				);
			}
		}

		const headerTaxEntities = taxCalc.header_taxes.map((ht) =>
			headerTaxRepo.create({
				company_id: companyId,
				tax_id: ht.tax_id,
				type: ht.type,
				description: ht.description,
				sri_tax_code: ht.sri_tax_code,
				tax_code: ht.tax_code,
				tax_rate: ht.tax_rate,
				base_type: ht.base_type,
				tax_base: ht.tax_base,
				tax_value: ht.tax_value,
				created_by: userId ?? null,
				enabled: true,
				deleted: false,
			}),
		);

		const invoice = invoiceRepo.create({
			company: { id: companyId } as any,
			establishment,
			emission_point: emissionPoint,
			branch_id: branch.id,
			branch_address: branch.address,
			logo_url: branch.logo_url || company.logo_url || null,
			warehouse_id: headerWarehouseId || null,
			sequential,
			invoice_number: invoiceNumber,
			issue_date: issueDate,
			customer_id_type: dto.customer_id_type || '05',
			customer_id_number: dto.customer_id_number.trim(),
			customer_name: dto.customer_name.trim(),
			customer_address: dto.customer_address?.trim() || '',
			customer_email: dto.customer_email?.trim() || '',
			customer_phone: dto.customer_phone?.trim() || '',
			payment_method: resolvedPayments[0]?.formaPago || dto.payment_method || '01',
			payments: resolvedPayments,
			access_key: accessKey,
			idempotency_key: idempotencyKey || null,
			status: 'ISSUED',
			subtotal: taxCalc.subtotal,
			discount_total: taxCalc.discount_total,
			tax_total: taxCalc.tax_total,
			total: taxCalc.total,
			notes: dto.notes || '',
			created_by: userId,
			enabled: true,
			deleted: false,
			details: detailEntities,
			taxes: headerTaxEntities,
		});

		const saved = await invoiceRepo.save(invoice);

		// Guardar el desglose de impuestos por cada línea con sus FKs reales (invoice_id e invoice_detail_id)
		const detailTaxEntities: InvoiceDetailTaxOrmEntity[] = [];
		for (let idx = 0; idx < saved.details.length; idx++) {
			const savedDetail = saved.details[idx];
			const calcLine = taxCalc.lines[idx];
			const lineTaxes: InvoiceDetailTaxOrmEntity[] = [];
			for (const t of calcLine.taxes) {
				const entity = detailTaxRepo.create({
					company_id: companyId,
					invoice_id: saved.id,
					invoice_detail_id: savedDetail.id,
					tax_id: t.tax_id,
					type: t.type,
					description: t.description,
					sri_tax_code: t.sri_tax_code,
					tax_code: t.tax_code,
					tax_rate: t.tax_rate,
					base_type: t.base_type,
					tax_units: t.tax_units,
					tax_base: t.tax_base,
					tax_value: t.tax_value,
					created_by: userId ?? null,
					enabled: true,
					deleted: false,
				});
				detailTaxEntities.push(entity);
				lineTaxes.push(entity);
			}
			savedDetail.taxes = lineTaxes;
		}
		if (detailTaxEntities.length > 0) {
			await detailTaxRepo.save(detailTaxEntities);
		}

		// Actualizar el nuevo correlativo en el detalle de la secuencia del punto de emisión para FACTURAS.
		// Sin try/catch: si esta consulta falla la transacción queda abortada y el error real debe propagarse.
		await commitCorrelativeSequential(manager, {
			companyId,
			branchId: branch.id,
			emissionPoint,
			documentType: 'FACTURAS',
			sequential,
		});

		return saved;
	}

	/** Facturas de la empresa; si se indica branchId, solo las de esa sucursal. */
	async findAll(companyId: number, branchId?: number) {
		return this.invoiceRepo.find({
			where: { company: { id: companyId }, deleted: false, ...(branchId ? { branch_id: branchId } : {}) },
			relations: ['details', 'details.taxes', 'taxes'],
			order: { id: 'DESC' },
		});
	}

	async findOne(id: number, companyId: number) {
		const invoice = await this.invoiceRepo.findOne({
			where: { id, company: { id: companyId }, deleted: false },
			relations: ['details', 'details.taxes', 'taxes'],
		});
		if (!invoice) throw new NotFoundException('Factura no encontrada.');
		return invoice;
	}

	async cancel(id: number, companyId: number) {
		// Lectura con bloqueo dentro de la transacción: dos anulaciones simultáneas no devuelven el stock dos veces.
		return this.dataSource.transaction(async (manager) => {
			const locked = await manager
				.createQueryBuilder(InvoiceOrmEntity, 'i')
				.setLock('pessimistic_write')
				.where('i.id = :id AND i.company_id = :companyId AND i.deleted = false', { id, companyId })
				.getOne();
			if (!locked) throw new NotFoundException('Factura no encontrada.');

			const invoice = await manager.getRepository(InvoiceOrmEntity).findOne({
				where: { id, company: { id: companyId }, deleted: false },
				relations: ['details'],
			});
			if (!invoice) throw new NotFoundException('Factura no encontrada.');
			if (invoice.status === 'CANCELED') return invoice;

			if (invoice.sri_status === 'AUTHORIZED' || invoice.status === 'AUTHORIZED') {
				throw new BadRequestException(
					'La factura está autorizada por el SRI y no se puede anular localmente. Emite una nota de crédito o anúlala primero en el SRI.',
				);
			}
			if (invoice.sri_status === 'IN_PROCESS') {
				throw new BadRequestException(
					'La factura fue recibida por el SRI y su autorización está en proceso. Consulta el estado en el SRI antes de anularla.',
				);
			}

			const activeCreditNotes = await manager
				.createQueryBuilder(CreditNoteOrmEntity, 'cn')
				.where('cn.company_id = :companyId AND cn.invoice_id = :id AND cn.deleted = false', { companyId, id })
				.andWhere("cn.status <> 'CANCELED'")
				.getCount();
			if (activeCreditNotes > 0) {
				throw new BadRequestException('La factura tiene notas de crédito vigentes y no se puede anular.');
			}

			// Al anular se devuelve al inventario el stock que descontó la factura (en la misma transacción).
			for (const d of invoice.details || []) {
				const isPhysical = d.item_type === 'PRODUCT' || d.item_type === 'ITEM';
				const warehouseId = d.warehouse_id || invoice.warehouse_id;
				if (!isPhysical || !d.item_id || !warehouseId) continue;

				// Solo se devuelve stock de las líneas que realmente registraron una salida al facturar.
				const exitMovements = await manager
					.createQueryBuilder(InventoryMovementOrmEntity, 'm')
					.where('m.company_id = :companyId AND m.product_id = :productId AND m.warehouse_id = :warehouseId', {
						companyId,
						productId: d.item_id,
						warehouseId,
					})
					.andWhere("m.movement_type = 'OUT' AND m.collection_origin_name = 'INVOICE'")
					.andWhere('m.collection_origin_document = :doc', { doc: invoice.invoice_number })
					.getCount();
				if (exitMovements === 0) continue;

				// Sin try/catch: si la devolución de stock falla, la anulación completa se revierte y se informa el error.
				await this.inventoryService.registerEntry(
					{
						companyId,
						warehouseId,
						productId: d.item_id,
						quantity: Number(d.quantity),
						movementReason: 'CUSTOMER_RETURN',
						collectionOriginName: 'INVOICE_CANCEL',
						collectionOriginDocument: `Anulación de factura ${invoice.invoice_number}`,
					},
					manager,
				);
			}
			await manager.getRepository(InvoiceOrmEntity).update({ id: invoice.id }, { status: 'CANCELED' });
			invoice.status = 'CANCELED';
			return invoice;
		});
	}

	/** Genera el XML del SRI, lo firma con el .p12 de la empresa y lo guarda. */
	async sign(id: number, companyId: number) {
		const invoice = await this.findOne(id, companyId);
		if (invoice.status === 'CANCELED') {
			throw new BadRequestException('No se puede firmar una factura anulada.');
		}
		// El XML que el SRI ya recibió o autorizó no se reemplaza por otro firmado después.
		if (invoice.sri_status === 'AUTHORIZED' || invoice.sri_status === 'IN_PROCESS') {
			throw new BadRequestException('La factura ya fue recibida por el SRI; no se puede volver a firmar.');
		}

		const signed = await this.sriDocumentFlow.signXmlWithCompanyCert(
			companyId,
			(company) => buildInvoiceXml(invoice, company),
			'No se pudo firmar la factura.',
		);

		await this.invoiceRepo.update(
			{ id },
			{ signed_xml: signed, signed_at: new Date(), sign_status: 'SIGNED' },
		);
		return { id, sign_status: 'SIGNED', file_name: `${invoice.access_key}.xml` };
	}

	/**
	 * Envía el XML firmado al SRI (recepción) y, si fue recibido, consulta la autorización.
	 * Guarda en la factura el estado, el número/fecha de autorización y los mensajes de rechazo.
	 */
	async sendToSri(id: number, companyId: number) {
		let invoice = await this.invoiceRepo
			.createQueryBuilder('i')
			.addSelect('i.signed_xml')
			.where('i.id = :id AND i.company_id = :companyId AND i.deleted = false', { id, companyId })
			.getOne();
		if (!invoice) throw new NotFoundException('Factura no encontrada.');
		if (invoice.status === 'CANCELED') throw new BadRequestException('No se puede enviar al SRI una factura anulada.');
		if (invoice.sri_status === 'AUTHORIZED') {
			return this.buildSriResult(
				id,
				'AUTHORIZED',
				invoice.sri_messages || [],
				invoice.sri_authorization_number,
				invoice.sri_authorization_date ? invoice.sri_authorization_date.toISOString() : undefined,
			);
		}
		// Ya fue recibida por el SRI: no se reenvía el mismo comprobante a recepción, solo se consulta la autorización.
		if (invoice.sri_status === 'IN_PROCESS') {
			return this.checkSriAuthorization(id, companyId);
		}

		// Tras una devolución o un rechazo el XML se regenera y se vuelve a firmar con los datos corregidos.
		const wasRejected = invoice.sri_status === 'RETURNED' || invoice.sri_status === 'NOT_AUTHORIZED';
		if (wasRejected || invoice.sign_status !== 'SIGNED' || !invoice.signed_xml) {
			await this.sign(id, companyId);
			invoice = await this.invoiceRepo
				.createQueryBuilder('i')
				.addSelect('i.signed_xml')
				.where('i.id = :id AND i.company_id = :companyId AND i.deleted = false', { id, companyId })
				.getOne();
			if (!invoice) throw new NotFoundException('Factura no encontrada tras firmar.');
		}

		const environment = await this.sriDocumentFlow.getSriEnvironment(companyId);
		const prevStatus = invoice.sri_status || 'NOT_SENT';

		let reception;
		try {
			reception = await this.sriDocumentFlow.sendReception(
				invoice.signed_xml,
				environment,
				'No se pudo enviar la factura al SRI.',
			);
		} catch (err: any) {
			if (err instanceof SriCommunicationError) {
				const msg = [{ identificador: 'COM', mensaje: err.message, tipo: 'ERROR' }];
				await this.invoiceRepo.update(
					{ id, company: { id: companyId } },
					{ sri_status: 'COMMUNICATION_ERROR', sri_messages: msg, sri_last_checked_at: new Date() },
				);
				await this.sriLogService?.record({
					companyId,
					documentType: 'INVOICE',
					documentId: id,
					previousStatus: prevStatus,
					newStatus: 'COMMUNICATION_ERROR',
					sriMessage: err.message,
					source: 'USER',
				});
				return this.buildSriResult(id, 'COMMUNICATION_ERROR', msg);
			}
			throw err;
		}

		const sentAt = new Date();
		if (reception.estado !== 'RECIBIDA') {
			// Si el SRI indica que la clave de acceso ya fue registrada (código 43), consultar autorización en vez de fallar.
			if (this.sriDocumentFlow.isAccessKeyAlreadyRegistered(reception)) {
				await this.invoiceRepo.update(
					{ id, company: { id: companyId } },
					{ sri_status: 'IN_PROCESS', sri_sent_at: sentAt },
				);
				return this.checkSriAuthorization(id, companyId);
			}
			// DEVUELTA: el SRI rechazó el comprobante en recepción (estructura, firma, clave de acceso, etc.).
			await this.invoiceRepo.update(
				{ id, company: { id: companyId } },
				{ sri_status: 'RETURNED', sri_sent_at: sentAt, sri_messages: reception.mensajes, sri_response_xml: reception.rawXml },
			);
			await this.sriLogService?.record({
				companyId,
				documentType: 'INVOICE',
				documentId: id,
				previousStatus: prevStatus,
				newStatus: 'RETURNED',
				sriMessage: reception.mensajes?.[0]?.mensaje || 'Comprobante devuelto por el SRI.',
				source: 'USER',
			});
			return this.buildSriResult(id, 'RETURNED', reception.mensajes);
		}

		// Recibida: el SRI procesa de forma asíncrona; se espera un momento antes de consultar la autorización.
		await this.invoiceRepo.update(
			{ id, company: { id: companyId } },
			{ sri_status: 'IN_PROCESS', sri_sent_at: sentAt, sri_messages: reception.mensajes, sri_response_xml: reception.rawXml },
		);
		await this.sriLogService?.record({
			companyId,
			documentType: 'INVOICE',
			documentId: id,
			previousStatus: prevStatus,
			newStatus: 'IN_PROCESS',
			sriMessage: 'Comprobante recibido por el SRI; consultando autorización.',
			source: 'USER',
		});
		await sleep(3000);
		try {
			return await this.checkSriAuthorization(id, companyId);
		} catch (e: any) {
			// La recepción fue correcta; si falla la consulta, la factura queda EN PROCESO y se puede consultar más tarde.
			return this.buildSriResult(id, 'IN_PROCESS', [
				{
					identificador: 'CONSULTA-PENDIENTE',
					mensaje: 'El SRI recibió la factura, pero no se pudo consultar su autorización. Vuelve a consultarla en unos minutos.',
					informacionAdicional: e?.message,
					tipo: 'ADVERTENCIA',
				},
			]);
		}
	}

	/** Consulta al SRI la autorización de una factura ya enviada y actualiza su estado. */
	async checkSriAuthorization(id: number, companyId: number) {
		const invoice = await this.findOne(id, companyId);
		if (invoice.status === 'CANCELED') {
			throw new BadRequestException('La factura está anulada; no se consulta ni se actualiza su autorización en el SRI.');
		}
		if (!invoice.access_key) throw new BadRequestException('La factura no tiene clave de acceso.');
		if (!invoice.sri_status || invoice.sri_status === 'NOT_SENT') {
			throw new BadRequestException('La factura aún no ha sido recibida por el SRI. Envíala primero.');
		}
		if (invoice.sri_status === 'AUTHORIZED') {
			return this.buildSriResult(
				id,
				'AUTHORIZED',
				invoice.sri_messages || [],
				invoice.sri_authorization_number ?? undefined,
				invoice.sri_authorization_date ? invoice.sri_authorization_date.toISOString() : undefined,
			);
		}

		const environment = await this.sriDocumentFlow.getSriEnvironment(companyId);
		const prevStatus = invoice.sri_status || 'NOT_SENT';

		let authorization;
		try {
			authorization = await this.sriDocumentFlow.queryAuthorization(
				invoice.access_key,
				environment,
				'No se pudo consultar la autorización en el SRI.',
			);
		} catch (err: any) {
			if (err instanceof SriCommunicationError) {
				const msg = [{ identificador: 'COM', mensaje: err.message, tipo: 'ERROR' }];
				await this.invoiceRepo.update(
					{ id, company: { id: companyId } },
					{ sri_status: 'COMMUNICATION_ERROR', sri_messages: msg, sri_last_checked_at: new Date() },
				);
				await this.sriLogService?.record({
					companyId,
					documentType: 'INVOICE',
					documentId: id,
					previousStatus: prevStatus,
					newStatus: 'COMMUNICATION_ERROR',
					sriMessage: err.message,
					source: 'USER',
				});
				return this.buildSriResult(id, 'COMMUNICATION_ERROR', msg);
			}
			throw err;
		}

		if (authorization.estado === 'AUTORIZADO') {
			// La condición sobre status evita autorizar una factura que se anuló mientras se consultaba al SRI.
			const updated = await this.invoiceRepo
				.createQueryBuilder()
				.update(InvoiceOrmEntity)
				.set({
					sri_status: 'AUTHORIZED',
					status: 'AUTHORIZED',
					sri_authorization_number: authorization.numeroAutorizacion ?? invoice.access_key,
					sri_authorization_date: authorization.fechaAutorizacion ? new Date(authorization.fechaAutorizacion) : new Date(),
					sri_messages: authorization.mensajes,
					sri_response_xml: authorization.rawXml,
					sri_last_checked_at: new Date(),
				})
				.where("id = :id AND status <> 'CANCELED'", { id })
				.execute();
			if (!updated.affected) {
				throw new BadRequestException('La factura fue anulada; no se actualiza su autorización en el SRI.');
			}
			await this.sriLogService?.record({
				companyId,
				documentType: 'INVOICE',
				documentId: id,
				previousStatus: prevStatus,
				newStatus: 'AUTHORIZED',
				sriMessage: 'Comprobante autorizado por el SRI.',
				source: 'USER',
			});
			this.voucherMailService?.scheduleAutoEmail('INVOICE', id, companyId);
			return this.buildSriResult(id, 'AUTHORIZED', authorization.mensajes, authorization.numeroAutorizacion ?? invoice.access_key, authorization.fechaAutorizacion);
		}

		if (authorization.estado === 'NO AUTORIZADO') {
			await this.invoiceRepo.update(
				{ id, company: { id: companyId } },
				{ sri_status: 'NOT_AUTHORIZED', sri_messages: authorization.mensajes, sri_response_xml: authorization.rawXml, sri_last_checked_at: new Date() },
			);
			await this.sriLogService?.record({
				companyId,
				documentType: 'INVOICE',
				documentId: id,
				previousStatus: prevStatus,
				newStatus: 'NOT_AUTHORIZED',
				sriMessage: authorization.mensajes?.[0]?.mensaje || 'No autorizado por el SRI.',
				source: 'USER',
			});
			return this.buildSriResult(id, 'NOT_AUTHORIZED', authorization.mensajes);
		}

		// El SRI no tiene respuesta para la clave. Si la factura estaba devuelta o no autorizada se conserva ese estado
		// (así puede corregirse y reenviarse); solo una factura recibida sigue EN PROCESO.
		if (invoice.sri_status !== 'IN_PROCESS') {
			return this.buildSriResult(id, invoice.sri_status, invoice.sri_messages || []);
		}
		await this.invoiceRepo.update({ id }, { sri_status: 'IN_PROCESS', sri_response_xml: authorization.rawXml });
		return this.buildSriResult(id, 'IN_PROCESS', authorization.mensajes);
	}

	private buildSriResult(id: number, sri_status: string, messages: SriMessage[], authorizationNumber?: string, authorizationDate?: string) {
		return {
			id,
			success: sri_status === 'AUTHORIZED',
			status: sri_status,
			sri_status,
			sri_authorization_number: authorizationNumber ?? null,
			sri_authorization_date: authorizationDate ?? null,
			sri_messages: messages || [],
		};
	}

	async emit(dto: CreateInvoiceDto, companyId: number, userId?: number, idempotencyKey?: string): Promise<EmitInvoiceResult> {
		const created = await this.create(dto, companyId, userId, idempotencyKey);
		let current = await this.findOne(created.id, companyId);
		let sriResult: any = (created as any)?.sri_result;
		let stage: EmitInvoiceResult['stage'] = current.sign_status === 'SIGNED' ? 'SIGNED' : 'CREATED';

		// Si auto_send_sri ya intentó firmar/enviar en create y falló antes de recibir respuesta del SRI
		if (sriResult?.error && current.sri_status !== 'IN_PROCESS' && current.sri_status !== 'AUTHORIZED' && current.sri_status !== 'NOT_AUTHORIZED') {
			return {
				invoice_id: current.id,
				access_key: current.access_key || '',
				document_number: current.invoice_number,
				status: 'ERROR',
				stage,
				messages: this.mapEmitMessages(sriResult.sri_messages, sriResult.error),
				retryable: true,
			};
		}

		// Paso 2: Firmar si aún no está firmada ni fue recibida por el SRI
		if (current.sign_status !== 'SIGNED' && current.sri_status !== 'AUTHORIZED' && current.sri_status !== 'IN_PROCESS') {
			try {
				await this.sign(current.id, companyId);
				stage = 'SIGNED';
				current = await this.findOne(current.id, companyId);
			} catch (err: any) {
				return {
					invoice_id: current.id,
					access_key: current.access_key || '',
					document_number: current.invoice_number,
					status: 'ERROR',
					stage: 'CREATED',
					messages: [{ identifier: 'SIGN-ERROR', message: err?.message || 'No se pudo firmar la factura.', type: 'ERROR' }],
					retryable: true,
				};
			}
		}

		// Paso 3: Enviar al SRI si aún no fue enviada
		if (!sriResult && current.sri_status !== 'AUTHORIZED' && current.sri_status !== 'IN_PROCESS' && current.sri_status !== 'RETURNED' && current.sri_status !== 'NOT_AUTHORIZED') {
			try {
				sriResult = await this.sendToSri(current.id, companyId);
				stage = 'SENT';
				current = await this.findOne(current.id, companyId);
			} catch (err: any) {
				current = await this.findOne(current.id, companyId);
				if (current.sri_status !== 'IN_PROCESS') {
					return {
						invoice_id: current.id,
						access_key: current.access_key || '',
						document_number: current.invoice_number,
						status: 'ERROR',
						stage,
						messages: [{ identifier: 'SEND-ERROR', message: err?.message || 'No se pudo enviar la factura al SRI.', type: 'ERROR' }],
						retryable: true,
					};
				}
			}
		} else if (sriResult || current.sri_status === 'AUTHORIZED' || current.sri_status === 'IN_PROCESS' || current.sri_status === 'RETURNED' || current.sri_status === 'NOT_AUTHORIZED') {
			stage = 'SENT';
		}

		// Paso 4: Si quedó EN PROCESO, ejecutar UNA sola consulta de autorización
		const statusAfterSend = sriResult?.sri_status || current.sri_status;
		if (statusAfterSend === 'IN_PROCESS') {
			try {
				sriResult = await this.checkSriAuthorization(current.id, companyId);
				stage = 'CHECKED';
				current = await this.findOne(current.id, companyId);
			} catch (err: any) {
				return {
					invoice_id: current.id,
					access_key: current.access_key || '',
					document_number: current.invoice_number,
					status: 'IN_PROCESS',
					stage: 'SENT',
					messages: this.mapEmitMessages(current.sri_messages, err?.message),
					retryable: true,
				};
			}
		} else if (statusAfterSend === 'AUTHORIZED' || statusAfterSend === 'NOT_AUTHORIZED') {
			stage = 'CHECKED';
		}

		const finalSriStatus = sriResult?.sri_status || current.sri_status;
		const rawMessages = sriResult?.sri_messages || current.sri_messages || [];

		if (finalSriStatus === 'AUTHORIZED') {
			const authNumber = sriResult?.sri_authorization_number || current.sri_authorization_number || undefined;
			const authDateRaw = sriResult?.sri_authorization_date || (current.sri_authorization_date ? current.sri_authorization_date.toISOString() : undefined);
			return {
				invoice_id: current.id,
				access_key: current.access_key || '',
				document_number: current.invoice_number,
				status: 'AUTHORIZED',
				stage: 'CHECKED',
				authorization_number: authNumber || undefined,
				authorization_date: authDateRaw || undefined,
				messages: this.mapEmitMessages(rawMessages),
				retryable: false,
			};
		}

		if (finalSriStatus === 'IN_PROCESS') {
			return {
				invoice_id: current.id,
				access_key: current.access_key || '',
				document_number: current.invoice_number,
				status: 'IN_PROCESS',
				stage,
				messages: this.mapEmitMessages(rawMessages),
				retryable: true,
			};
		}

		if (finalSriStatus === 'RETURNED' || finalSriStatus === 'NOT_AUTHORIZED') {
			return {
				invoice_id: current.id,
				access_key: current.access_key || '',
				document_number: current.invoice_number,
				status: 'REJECTED',
				stage,
				messages: this.mapEmitMessages(rawMessages),
				retryable: false,
			};
		}

		return {
			invoice_id: current.id,
			access_key: current.access_key || '',
			document_number: current.invoice_number,
			status: 'ERROR',
			stage,
			messages: this.mapEmitMessages(rawMessages, 'Estado SRI no concluyente.'),
			retryable: true,
		};
	}

	private mapEmitMessages(messages?: SriMessage[] | null, fallbackError?: string): EmitInvoiceMessage[] {
		const mapped = (messages || []).map((m) => ({
			identifier: m.identificador || 'SRI',
			message: m.informacionAdicional ? `${m.mensaje} (${m.informacionAdicional})` : m.mensaje,
			type: m.tipo,
		}));
		if (mapped.length === 0 && fallbackError) {
			mapped.push({ identifier: 'ERROR', message: fallbackError, type: 'ERROR' });
		}
		return mapped;
	}

	async getSignedXml(id: number, companyId: number) {
		const invoice = await this.invoiceRepo
			.createQueryBuilder('i')
			.addSelect('i.signed_xml')
			.where('i.id = :id AND i.company_id = :companyId AND i.deleted = false', { id, companyId })
			.getOne();
		if (!invoice) throw new NotFoundException('Factura no encontrada.');
		if (!invoice.signed_xml) throw new BadRequestException('La factura aún no está firmada.');
		return { file_name: `${invoice.access_key}.xml`, xml: invoice.signed_xml };
	}
}

