import { Injectable, NotFoundException, BadRequestException, ConflictException, Optional } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import Decimal from 'decimal.js';
import { randomUUID } from 'crypto';
import { TaxService } from 'src/modules/configuration/application/tax.service';
import { BulkImportsService } from 'src/modules/bulk-imports/application/bulk-imports.service';
import { TaxOrmEntity } from 'src/modules/configuration/infrastructure/persistence/tax.orm-entity';
import {
	InventoryCategoryOrmEntity,
	InventoryItemOrmEntity,
	InventoryItemTaxOrmEntity,
	InventoryServiceOrmEntity,
	InventoryServiceTaxOrmEntity,
	InventorySubcontractOrmEntity,
	InventorySubcontractTaxOrmEntity,
	InventoryWarehouseOrmEntity,
	ItemOrmEntity,
	ItemTaxOrmEntity,
	InventoryBalanceOrmEntity,
	InventoryMovementOrmEntity,
} from '../infrastructure/persistence/inventory.orm-entity';
import {
	CreateInventoryItemDto,
	UpdateInventoryItemDto,
	CreateInventoryServiceDto,
	UpdateInventoryServiceDto,
	CreateInventorySubcontractDto,
	UpdateInventorySubcontractDto,
	CreateInventoryCategoryDto,
	UpdateInventoryCategoryDto,
	CreateInventoryWarehouseDto,
	UpdateInventoryWarehouseDto,
	CreateUnifiedItemDto,
	UpdateUnifiedItemDto,
	CreateInventoryMovementDto,
	CreateInventoryAdjustmentDto,
	CreateInventoryTransferDto,
} from './dto/inventory.dto';

@Injectable()
export class InventoryService {
	constructor(
		@InjectRepository(InventoryItemOrmEntity)
		private readonly itemRepo: Repository<InventoryItemOrmEntity>,
		@InjectRepository(InventoryServiceOrmEntity)
		private readonly serviceRepo: Repository<InventoryServiceOrmEntity>,
		@InjectRepository(InventorySubcontractOrmEntity)
		private readonly subcontractRepo: Repository<InventorySubcontractOrmEntity>,
		@InjectRepository(InventoryCategoryOrmEntity)
		private readonly categoryRepo: Repository<InventoryCategoryOrmEntity>,
		@InjectRepository(InventoryWarehouseOrmEntity)
		private readonly warehouseRepo: Repository<InventoryWarehouseOrmEntity>,
		@InjectRepository(ItemOrmEntity)
		private readonly unifiedItemRepo: Repository<ItemOrmEntity>,
		@InjectRepository(InventoryBalanceOrmEntity)
		private readonly balanceRepo: Repository<InventoryBalanceOrmEntity>,
		@InjectRepository(InventoryMovementOrmEntity)
		private readonly movementRepo: Repository<InventoryMovementOrmEntity>,
		@InjectDataSource()
		private readonly dataSource: DataSource,
		@Optional()
		private readonly taxService?: TaxService,
		@Optional()
		private readonly bulkImportsService?: BulkImportsService,
	) {}

	private async resolveInventoryTaxes(
		vatTaxIdInput?: number | null,
		extraTaxIdsInput?: number[],
	): Promise<{ vat_tax_id: number; extra_tax_ids: number[] }> {
		const vatTaxId =
			vatTaxIdInput !== undefined && vatTaxIdInput !== null && Number(vatTaxIdInput) > 0
				? Number(vatTaxIdInput)
				: null;
		if (!vatTaxId) {
			throw new BadRequestException('Debe seleccionar un impuesto IVA válido (vat_tax_id).');
		}

		const rawExtras = Array.isArray(extraTaxIdsInput)
			? extraTaxIdsInput.map(Number).filter((id) => Number.isFinite(id) && id > 0)
			: [];
		const extraTaxIds = Array.from(new Set(rawExtras));
		if (extraTaxIds.length !== rawExtras.length) {
			throw new BadRequestException('No se permiten impuestos adicionales repetidos.');
		}

		if (this.taxService) {
			const idsToCheck = [vatTaxId, ...extraTaxIds];
			const rows = await this.taxService.findEnabledByIds(idsToCheck);
			const byId = new Map(rows.map((r) => [r.id, r]));

			const vat = byId.get(vatTaxId);
			if (!vat) {
				throw new BadRequestException(`El impuesto IVA ID ${vatTaxId} no existe o está inactivo.`);
			}
			if (String(vat.sri_tax_code) !== '2') {
				throw new BadRequestException(`El impuesto "${vat.description}" no corresponde a IVA (código SRI '2').`);
			}

			const seenSriCodes = new Set<string>();
			for (const eid of extraTaxIds) {
				const extra = byId.get(eid);
				if (!extra) {
					throw new BadRequestException(`El impuesto adicional ID ${eid} no existe o está inactivo.`);
				}
				const code = String(extra.sri_tax_code);
				if (code === '2') {
					throw new BadRequestException(`El impuesto "${extra.description}" es IVA; debe asignarse como vat_tax_id.`);
				}
				if (seenSriCodes.has(code)) {
					throw new BadRequestException(
						`No puede asignar más de un impuesto adicional con el mismo código SRI (${code}).`,
					);
				}
				seenSriCodes.add(code);
			}
		}

		return { vat_tax_id: vatTaxId, extra_tax_ids: extraTaxIds };
	}

	private async syncExtraTaxLinks(
		manager: EntityManager,
		joinEntity: any,
		fkCol: string,
		entityId: number,
		extraTaxIds: number[],
	): Promise<void> {
		await manager.delete(joinEntity, { [fkCol]: entityId });
		if (extraTaxIds.length > 0) {
			const rows = extraTaxIds.map((taxId) =>
				manager.create(joinEntity, { [fkCol]: entityId, tax_id: taxId }),
			);
			await manager.save(joinEntity, rows);
		}
	}

	private serializeTaxSummary(tax?: TaxOrmEntity | null) {
		if (!tax) return null;
		return {
			id: tax.id,
			code: tax.code,
			type: tax.type,
			sri_tax_code: tax.sri_tax_code,
			sri_percentage_code: tax.sri_percentage_code,
			description: tax.description,
			percentage: Number(tax.percentage || 0),
			calculation_method: tax.calculation_method,
			unit_amount: Number(tax.unit_amount || 0),
			base_type: tax.base_type,
			applies_to_vat_base: Boolean(tax.applies_to_vat_base),
			receives_prior_tax_base: Boolean(tax.receives_prior_tax_base),
			calculation_order: Number(tax.calculation_order || 20),
			verified: tax.verified !== false,
			status: tax.status,
		};
	}

	private extractExtraTaxes(links?: Array<{ tax_id: number; tax?: TaxOrmEntity | null }>) {
		const validLinks = Array.isArray(links) ? links : [];
		const extraTaxes = validLinks
			.map((l) => this.serializeTaxSummary(l.tax))
			.filter((t): t is NonNullable<ReturnType<InventoryService['serializeTaxSummary']>> => Boolean(t))
			.sort((a, b) => a.calculation_order - b.calculation_order || a.id - b.id);
		const extraTaxIds = extraTaxes.length > 0 ? extraTaxes.map((t) => t.id) : validLinks.map((l) => l.tax_id);
		return { extraTaxes, extraTaxIds };
	}

	private async generateNextCode(
		repo: Repository<any>,
		companyId: number,
		defaultPrefix: string,
	): Promise<string> {
		const all = await repo.find({
			where: { company: { id: companyId } },
			select: ['id', 'code'],
			order: { id: 'DESC' },
		});

		if (all.length === 0) {
			return `${defaultPrefix}001`;
		}

		const last = all[0];
		const match = String(last.code || '').trim().match(/^(.*?)(\d+)$/);

		let prefix = defaultPrefix;
		let padLen = 3;
		let nextNum = all.length + 1;

		if (match) {
			prefix = match[1];
			padLen = match[2].length;
			nextNum = parseInt(match[2], 10) + 1;
		}

		const existingCodes = new Set(all.map((r: any) => String(r.code || '').toUpperCase()));
		let candidate = `${prefix}${String(nextNum).padStart(padLen, '0')}`;
		while (existingCodes.has(candidate.toUpperCase())) {
			nextNum++;
			candidate = `${prefix}${String(nextNum).padStart(padLen, '0')}`;
		}

		return candidate;
	}

	// =========================================================================
	// 1. CRUD DE ÍTEMS / ARTÍCULOS FÍSICOS (tab_inventory_item)
	// =========================================================================
	async listItems(companyId: number) {
		const rows = await this.itemRepo.find({
			where: { company: { id: companyId }, deleted: false },
			relations: ['company', 'vat_tax', 'extra_tax_links', 'extra_tax_links.tax'],
			order: { id: 'DESC' },
		});
		return rows.map((r) => this.mapItem(r));
	}

	async createItem(dto: CreateInventoryItemDto, companyId: number, userId?: number) {
		const nextCode = dto.code?.trim() || (await this.generateNextCode(this.itemRepo, companyId, 'ART-'));
		const categoryId = dto.category_id ?? dto.categoryId;
		let categoryName = dto.category?.trim();
		if (categoryId && !categoryName) {
			const cat = await this.categoryRepo.findOne({ where: { id: Number(categoryId), company: { id: companyId } } });
			if (cat) categoryName = cat.name;
		}

		const initialStock = Number(dto.stock_current ?? dto.stockCurrent ?? 0);
		if (!Number.isFinite(initialStock) || initialStock < 0) {
			throw new BadRequestException('El stock inicial no puede ser negativo.');
		}
		const requestedWarehouseId = (dto.warehouse_id ?? dto.warehouseId) ? Number(dto.warehouse_id ?? dto.warehouseId) : undefined;

		const resolvedTaxes = await this.resolveInventoryTaxes(
			dto.vat_tax_id ?? dto.vatTaxId,
			dto.extra_tax_ids ?? dto.extraTaxIds,
		);

		// Artículo, espejo en el catálogo unificado y stock inicial se confirman o se revierten juntos.
		return this.dataSource.transaction(async (manager) => {
			const entity = manager.create(InventoryItemOrmEntity, {
				code: nextCode,
				sku: dto.sku || '',
				name: dto.name,
				category_id: categoryId ? Number(categoryId) : undefined,
				category: categoryName || 'General',
				unit_measure: dto.unit_measure || dto.unit || 'UND',
				cost_price: Number(dto.cost_price ?? dto.costPrice ?? 0),
				sale_price: Number(dto.sale_price ?? dto.salePrice ?? 0),
				vat_tax_id: resolvedTaxes.vat_tax_id,
				tax_units_per_unit: Number(dto.tax_units_per_unit ?? dto.taxUnitsPerUnit ?? 1),
				// El stock no se escribe directo: lo fija el movimiento de apertura (saldo + kardex) más abajo.
				stock_current: 0,
				stock_min: Number(dto.stock_min ?? dto.stockMin ?? 0),
				warehouse_id: requestedWarehouseId,
				warehouse_location: dto.warehouse_location || dto.location || 'Bodega Principal',
				description: dto.description || '',
				enabled: dto.enabled ?? dto.status ?? true,
				is_bulk_import: false,
				deleted: false,
				company: { id: companyId } as any,
				created_by: userId,
			});
			const saved = await manager.save(InventoryItemOrmEntity, entity);
			await this.syncExtraTaxLinks(
				manager,
				InventoryItemTaxOrmEntity,
				'item_id',
				saved.id,
				resolvedTaxes.extra_tax_ids,
			);
			await this.ensureItemInUnified(manager, saved, companyId, resolvedTaxes.extra_tax_ids);

			if (initialStock > 0) {
				const warehouseId = await this.resolveStockWarehouseId(manager, companyId, requestedWarehouseId);
				await this.registerEntry(
					{
						companyId,
						warehouseId,
						productId: saved.id,
						quantity: initialStock,
						unitCost: Number(saved.cost_price || 0),
						movementReason: 'OPENING',
						collectionOriginName: 'INITIAL_STOCK',
						collectionOriginDocument: `Apertura inicial ítem ${saved.code}`,
						createdUserId: userId,
					},
					manager,
				);
			}

			const fresh = await manager.findOne(InventoryItemOrmEntity, {
				where: { id: saved.id },
				relations: ['company', 'vat_tax', 'extra_tax_links', 'extra_tax_links.tax'],
			});
			return this.mapItem(fresh || saved, companyId);
		});
	}

	async bulkCreateItems(
		dto: {
			items: Array<CreateInventoryItemDto & { vat_tax?: string }>;
			fileName?: string;
			mimeType?: string;
			fileBase64?: string;
		},
		companyId: number,
		userId?: number,
		userName?: string,
	) {
		const rows = Array.isArray(dto?.items) ? dto.items : [];
		if (rows.length === 0) {
			throw new BadRequestException('Debe enviar al menos un artículo para importar.');
		}

		const result = await this.dataSource.transaction(async (manager) => {
			const itemRepo = manager.getRepository(InventoryItemOrmEntity);
			const catRepo = manager.getRepository(InventoryCategoryOrmEntity);
			const taxRepo = manager.getRepository(TaxOrmEntity);

			const [existingItems, categories, vatTaxes] = await Promise.all([
				itemRepo.find({
					where: { company: { id: companyId }, deleted: false },
					select: ['id', 'code', 'name'],
				}),
				catRepo.find({
					where: { company: { id: companyId }, deleted: false, enabled: true },
					select: ['id', 'code', 'name', 'category_type'],
				}),
				taxRepo.find({
					where: { sri_tax_code: '2', status: 'ACTIVO', deleted: false },
				}),
			]);

			const usedCodes = new Set(existingItems.map((i) => (i.code || '').trim().toUpperCase()).filter(Boolean));
			const usedNames = new Set(existingItems.map((i) => (i.name || '').trim().toLowerCase()).filter(Boolean));

			const productCategories = categories.filter(
				(c) => !c.category_type || c.category_type === 'PRODUCT' || c.category_type === 'ALL',
			);

			let maxSeq = 0;
			for (const i of existingItems) {
				const match = /^ART-(\d+)$/i.exec((i.code || '').trim());
				if (match) {
					const num = parseInt(match[1], 10);
					if (num > maxSeq) maxSeq = num;
				}
			}

			const nextAutoCode = () => {
				do {
					maxSeq += 1;
					const candidate = `ART-${String(maxSeq).padStart(3, '0')}`;
					if (!usedCodes.has(candidate)) {
						usedCodes.add(candidate);
						return candidate;
					}
				} while (true);
			};

			const normalizeKey = (s: string) =>
				s
					.trim()
					.normalize('NFD')
					.replace(/[\u0300-\u036f]/g, '')
					.toLowerCase();

			const resolveCategory = (rawId?: number, rawLabel?: string) => {
				if (rawId) {
					return productCategories.find((c) => c.id === Number(rawId)) || null;
				}
				const key = normalizeKey(rawLabel || '');
				if (!key) return null;
				return (
					productCategories.find(
						(c) => normalizeKey(c.name) === key || normalizeKey(c.code) === key,
					) || null
				);
			};

			const resolveVatTax = (rawId?: number, rawLabel?: string) => {
				if (rawId) {
					return vatTaxes.find((t) => t.id === Number(rawId)) || null;
				}
				const key = normalizeKey(rawLabel || '');
				if (!key) return null;
				return (
					vatTaxes.find(
						(t) =>
							normalizeKey(t.description) === key ||
							normalizeKey(t.code) === key ||
							`${Number(t.percentage)}%` === key ||
							String(Number(t.percentage)) === key,
					) || null
				);
			};

			const created: any[] = [];
			const errors: Array<{ row: number; code: string; name: string; message: string }> = [];

			for (let idx = 0; idx < rows.length; idx++) {
				const item = rows[idx];
				const rowNum = idx + 1;
				const name = (item?.name || '').trim();
				const rawCode = (item?.code || '').trim().toUpperCase();

				if (!name) {
					errors.push({ row: rowNum, code: rawCode, name: '', message: 'El nombre del artículo es obligatorio.' });
					continue;
				}
				if (usedNames.has(name.toLowerCase())) {
					errors.push({
						row: rowNum,
						code: rawCode,
						name,
						message: `Ya existe un artículo con el nombre "${name}".`,
					});
					continue;
				}
				if (rawCode && usedCodes.has(rawCode)) {
					errors.push({
						row: rowNum,
						code: rawCode,
						name,
						message: `Ya existe un artículo con el código "${rawCode}".`,
					});
					continue;
				}

				const cat = resolveCategory(item?.category_id ?? item?.categoryId, item?.category);
				if (!cat) {
					errors.push({
						row: rowNum,
						code: rawCode,
						name,
						message: `Categoría de producto inválida o inactiva: "${item?.category || item?.category_id || ''}".`,
					});
					continue;
				}

				const vatTax = resolveVatTax(item?.vat_tax_id ?? item?.vatTaxId, item?.vat_tax);
				if (!vatTax) {
					errors.push({
						row: rowNum,
						code: rawCode,
						name,
						message: `Impuesto IVA inválido o inactivo: "${item?.vat_tax || item?.vat_tax_id || ''}".`,
					});
					continue;
				}

				const costPrice = Number(item?.cost_price ?? item?.costPrice ?? 0);
				const salePrice = Number(item?.sale_price ?? item?.salePrice ?? 0);
				const stockMin = Number(item?.stock_min ?? item?.stockMin ?? 0);
				if (!Number.isFinite(costPrice) || costPrice < 0) {
					errors.push({ row: rowNum, code: rawCode, name, message: 'El costo referencial no es válido.' });
					continue;
				}
				if (!Number.isFinite(salePrice) || salePrice < 0) {
					errors.push({ row: rowNum, code: rawCode, name, message: 'El precio de venta no es válido.' });
					continue;
				}
				if (!Number.isFinite(stockMin) || stockMin < 0) {
					errors.push({ row: rowNum, code: rawCode, name, message: 'El stock mínimo no es válido.' });
					continue;
				}

				const finalCode = rawCode || nextAutoCode();
				if (rawCode) usedCodes.add(rawCode);
				usedNames.add(name.toLowerCase());

				const entity = itemRepo.create({
					code: finalCode,
					sku: (item?.sku || '').trim(),
					name,
					category_id: cat.id,
					category: cat.name,
					unit_measure: (item?.unit_measure || item?.unit || 'UND').trim().toUpperCase() || 'UND',
					cost_price: costPrice,
					sale_price: salePrice,
					vat_tax_id: vatTax.id,
					tax_units_per_unit: 1,
					stock_current: 0,
					stock_min: stockMin,
					warehouse_location: 'Bodega Principal',
					description: (item?.description || '').trim(),
					enabled: true,
					is_bulk_import: true,
					deleted: false,
					company: { id: companyId } as any,
					created_by: userId,
				});
				const saved = await itemRepo.save(entity);
				await this.ensureItemInUnified(manager, saved, companyId, []);

				const fresh = await itemRepo.findOne({
					where: { id: saved.id },
					relations: ['company', 'vat_tax', 'extra_tax_links', 'extra_tax_links.tax'],
				});
				created.push(this.mapItem(fresh || saved, companyId));
			}

			return {
				createdCount: created.length,
				skippedCount: errors.length,
				created,
				errors,
			};
		});

		if (this.bulkImportsService) {
			await this.bulkImportsService.recordImport({
				companyId,
				module: 'INVENTORY',
				entityType: 'ITEMS',
				fileName: dto.fileName,
				mimeType: dto.mimeType,
				fileBase64: dto.fileBase64,
				totalRows: rows.length,
				createdCount: result.createdCount,
				skippedCount: result.skippedCount,
				errors: result.errors,
				createdBy: userId ?? null,
				createdUserName: userName ?? null,
			});
		}

		return result;
	}

	async updateItem(id: number, companyId: number, dto: UpdateInventoryItemDto) {
		return this.dataSource.transaction(async (manager) => {
			const existing = await manager.findOne(InventoryItemOrmEntity, {
				where: { id, company: { id: companyId }, deleted: false },
				relations: ['company', 'extra_tax_links'],
			});
			if (!existing) throw new NotFoundException('Artículo no encontrado');

			existing.sku = dto.sku ?? existing.sku;
			existing.name = dto.name ?? existing.name;

			const categoryId = dto.category_id ?? dto.categoryId;
			if (categoryId !== undefined) existing.category_id = Number(categoryId);
			let categoryName = dto.category;
			if (categoryId && !categoryName) {
				const cat = await manager.findOne(InventoryCategoryOrmEntity, { where: { id: Number(categoryId), company: { id: companyId } } });
				if (cat) categoryName = cat.name;
			}
			if (categoryName !== undefined) existing.category = categoryName;

			existing.unit_measure = dto.unit_measure ?? dto.unit ?? existing.unit_measure;
			const costPrice = dto.cost_price ?? dto.costPrice;
			if (costPrice !== undefined) existing.cost_price = Number(costPrice);
			const salePrice = dto.sale_price ?? dto.salePrice;
			if (salePrice !== undefined) existing.sale_price = Number(salePrice);
			const nextVatInput = dto.vat_tax_id !== undefined ? dto.vat_tax_id : dto.vatTaxId;
			const nextExtraInput = dto.extra_tax_ids !== undefined ? dto.extra_tax_ids : dto.extraTaxIds;
			const existingExtraIds = Array.isArray(existing.extra_tax_links)
				? existing.extra_tax_links.map((l) => l.tax_id)
				: [];
			let finalExtraIds = existingExtraIds;
			if (nextVatInput !== undefined || nextExtraInput !== undefined) {
				const resolvedTaxes = await this.resolveInventoryTaxes(
					nextVatInput !== undefined ? nextVatInput : existing.vat_tax_id,
					nextExtraInput !== undefined ? nextExtraInput : existingExtraIds,
				);
				existing.vat_tax_id = resolvedTaxes.vat_tax_id;
				finalExtraIds = resolvedTaxes.extra_tax_ids;
			}
			const taxUnitsInput = dto.tax_units_per_unit ?? dto.taxUnitsPerUnit;
			if (taxUnitsInput !== undefined) existing.tax_units_per_unit = Number(taxUnitsInput);
			// stock_current no se asigna aquí: un cambio de stock se registra como movimiento de ajuste más abajo.
			const stockCurrent = dto.stock_current ?? dto.stockCurrent;
			const stockMin = dto.stock_min ?? dto.stockMin;
			if (stockMin !== undefined) existing.stock_min = Number(stockMin);
			const warehouseId = dto.warehouse_id ?? dto.warehouseId;
			if (warehouseId !== undefined) existing.warehouse_id = Number(warehouseId);
			existing.warehouse_location = dto.warehouse_location ?? dto.location ?? existing.warehouse_location;
			existing.description = dto.description ?? existing.description;
			const statusVal = dto.enabled ?? dto.status;
			if (statusVal !== undefined) existing.enabled = statusVal;

			const saved = await manager.save(InventoryItemOrmEntity, existing);
			if (nextVatInput !== undefined || nextExtraInput !== undefined) {
				await this.syncExtraTaxLinks(
					manager,
					InventoryItemTaxOrmEntity,
					'item_id',
					saved.id,
					finalExtraIds,
				);
			}
			await this.ensureItemInUnified(manager, saved, companyId, finalExtraIds);

			if (stockCurrent !== undefined) {
				const targetNumber = Number(stockCurrent);
				if (!Number.isFinite(targetNumber) || targetNumber < 0) {
					throw new BadRequestException('El stock no puede ser negativo.');
				}
				const target = new Decimal(targetNumber);
				// El stock real es la suma de saldos por bodega; la diferencia se registra como ajuste (kardex + saldo).
				const balanceRow = await manager
					.createQueryBuilder(InventoryBalanceOrmEntity, 'b')
					.select('COALESCE(SUM(b.stock), 0)', 'total')
					.where('b.company_id = :companyId AND b.product_id = :productId', { companyId, productId: saved.id })
					.getRawOne();
				const difference = target.minus(new Decimal(balanceRow?.total || 0));

				if (!difference.isZero()) {
					const stockWarehouseId = await this.resolveStockWarehouseId(manager, companyId, saved.warehouse_id || undefined);
					const common = {
						companyId,
						warehouseId: stockWarehouseId,
						productId: saved.id,
						quantity: difference.abs().toNumber(),
						movementReason: 'ADJUSTMENT' as const,
						collectionOriginName: 'ITEM_STOCK_EDIT',
						collectionOriginDocument: `Ajuste de stock ítem ${saved.code}`,
					};
					if (difference.isPositive()) {
						await this.registerEntry({ ...common, unitCost: Number(saved.cost_price || 0) }, manager);
					} else {
						await this.registerExit(common, manager);
					}
				}
				// stock_current del artículo queda igual a la suma real de saldos.
				await manager.query(`UPDATE tab_inventory_item SET stock_current = $1 WHERE id = $2 AND company_id = $3`, [
					target.toNumber(),
					saved.id,
					companyId,
				]);
			}

			const fresh = await manager.findOne(InventoryItemOrmEntity, {
				where: { id: saved.id },
				relations: ['company', 'vat_tax', 'extra_tax_links', 'extra_tax_links.tax'],
			});
			return this.mapItem(fresh || saved, companyId);
		});
	}

	async deleteItem(id: number, companyId: number) {
		const existing = await this.itemRepo.findOne({ where: { id, company: { id: companyId } }, select: ['id', 'code'] });
		await this.itemRepo.update({ id, company: { id: companyId } }, { deleted: true, enabled: false });
		// Solo se marca el espejo de este artículo (misma empresa, tipo PRODUCT y mismo código), nunca otra fila con el mismo id.
		if (existing) {
			await this.dataSource.query(
				`UPDATE tab_items SET deleted = true, ind_active = false WHERE id = $1 AND company_id = $2 AND item_type = 'PRODUCT' AND code = $3`,
				[id, companyId, existing.code],
			);
		}
		return { deleted: true, id };
	}

	/** Bodega donde se registra el stock de un artículo: la indicada o, si no hay, la predeterminada activa de la empresa. */
	private async resolveStockWarehouseId(manager: EntityManager, companyId: number, preferredId?: number): Promise<number> {
		if (preferredId) return preferredId;
		const warehouses = await manager.find(InventoryWarehouseOrmEntity, {
			where: { company: { id: companyId }, deleted: false, enabled: true },
			order: { is_default: 'DESC', id: 'ASC' },
			take: 1,
		});
		if (warehouses.length === 0) {
			throw new BadRequestException('Para registrar stock se necesita una bodega activa. Crea una bodega o indica la bodega del artículo.');
		}
		return warehouses[0].id;
	}

	/**
	 * Refleja un artículo legacy (tab_inventory_item) en el catálogo unificado (tab_items) con su mismo id.
	 * Las dos tablas tienen secuencias independientes, así que ese id puede estar ocupado por otro concepto:
	 * la fila existente solo se actualiza si es de la MISMA empresa, de tipo PRODUCT y con el MISMO código;
	 * nunca se cambia company_id ni se sobrescribe una fila ajena. Si el id está ocupado se rechaza la operación.
	 */
	private async ensureItemInUnified(
		manager: EntityManager,
		legacyItem: InventoryItemOrmEntity,
		companyId: number,
		extraTaxIds: number[] = [],
	): Promise<void> {
		// Sin try/catch: dentro de una transacción un error de consulta la deja abortada y debe propagarse.
		const rows = await manager.query(`
			INSERT INTO tab_items (
				id, company_id, product_category_id, category_name, code, sku, name, description,
				item_type, unit_measure, sale_price, purchase_price, vat_tax_id, tax_units_per_unit, ind_active, deleted, created_at, updated_at
			) VALUES (
				$1, $2, $3, $4, $5, $6, $7, $8, 'PRODUCT', $9, $10, $11, $12, $13, $14, $15, NOW(), NOW()
			) ON CONFLICT (id) DO UPDATE SET
				product_category_id = EXCLUDED.product_category_id,
				category_name = EXCLUDED.category_name,
				sku = EXCLUDED.sku,
				name = EXCLUDED.name,
				description = EXCLUDED.description,
				unit_measure = EXCLUDED.unit_measure,
				sale_price = EXCLUDED.sale_price,
				purchase_price = EXCLUDED.purchase_price,
				vat_tax_id = EXCLUDED.vat_tax_id,
				tax_units_per_unit = EXCLUDED.tax_units_per_unit,
				ind_active = EXCLUDED.ind_active,
				deleted = EXCLUDED.deleted,
				updated_at = NOW()
			WHERE tab_items.company_id = EXCLUDED.company_id
			  AND tab_items.item_type = 'PRODUCT'
			  AND tab_items.code = EXCLUDED.code
			RETURNING id;
		`, [
			legacyItem.id,
			companyId,
			legacyItem.category_id || null,
			legacyItem.category || null,
			legacyItem.code,
			legacyItem.sku || null,
			legacyItem.name,
			legacyItem.description || null,
			legacyItem.unit_measure || 'UND',
			Number(legacyItem.sale_price || 0),
			Number(legacyItem.cost_price || 0),
			legacyItem.vat_tax_id ?? null,
			Number(legacyItem.tax_units_per_unit || 1),
			legacyItem.enabled !== false,
			legacyItem.deleted || false,
		]);

		if (!Array.isArray(rows) || rows.length === 0) {
			throw new ConflictException(
				`El artículo "${legacyItem.name}" (${legacyItem.code}) no se puede vincular al catálogo unificado: el id ${legacyItem.id} ya pertenece a otro concepto. No se modificó ese concepto.`,
			);
		}

		await this.syncExtraTaxLinks(manager, ItemTaxOrmEntity, 'item_id', legacyItem.id, extraTaxIds);
	}

	private mapItem(r: InventoryItemOrmEntity, fallbackCompanyId?: number) {
		const status = r.enabled !== false;
		const { extraTaxes, extraTaxIds } = this.extractExtraTaxes(r.extra_tax_links);
		const vatTax = this.serializeTaxSummary(r.vat_tax);
		return {
			id: r.id,
			companyId: r.company?.id || fallbackCompanyId || 1,
			code: r.code,
			sku: r.sku || '',
			name: r.name,
			categoryId: r.category_id,
			category_id: r.category_id,
			category: r.category || 'General',
			unit: r.unit_measure || 'UND',
			unit_measure: r.unit_measure || 'UND',
			costPrice: Number(r.cost_price || 0),
			cost_price: Number(r.cost_price || 0),
			salePrice: Number(r.sale_price || 0),
			sale_price: Number(r.sale_price || 0),
			vat_tax_id: r.vat_tax_id ?? null,
			vatTaxId: r.vat_tax_id ?? null,
			vat_tax: vatTax,
			extra_tax_ids: extraTaxIds,
			extraTaxIds: extraTaxIds,
			extra_taxes: extraTaxes,
			tax_units_per_unit: Number(r.tax_units_per_unit || 1),
			taxUnitsPerUnit: Number(r.tax_units_per_unit || 1),
			taxRate: r.vat_tax ? Number(r.vat_tax.percentage) : null,
			tax_rate: r.vat_tax ? Number(r.vat_tax.percentage) : null,
			stockCurrent: Number(r.stock_current || 0),
			stock_current: Number(r.stock_current || 0),
			stockMin: Number(r.stock_min || 0),
			stock_min: Number(r.stock_min || 0),
			warehouseId: r.warehouse_id,
			warehouse_id: r.warehouse_id,
			location: r.warehouse_location || 'Bodega Principal',
			warehouse_location: r.warehouse_location || 'Bodega Principal',
			description: r.description || '',
			status,
			enabled: status,
			is_bulk_import: Boolean(r.is_bulk_import),
			created_at: r.created_at,
		};
	}

	// =========================================================================
	// 2. CRUD DE SERVICIOS PROPIOS (tab_inventory_service)
	// =========================================================================
	async listServices(companyId: number) {
		const rows = await this.serviceRepo.find({
			where: { company: { id: companyId }, deleted: false },
			relations: ['company', 'vat_tax', 'extra_tax_links', 'extra_tax_links.tax'],
			order: { id: 'DESC' },
		});
		return rows.map((r) => this.mapService(r));
	}

	async createService(dto: CreateInventoryServiceDto, companyId: number, userId?: number) {
		const nextCode = dto.code?.trim() || (await this.generateNextCode(this.serviceRepo, companyId, 'SRV-'));
		const resolvedTaxes = await this.resolveInventoryTaxes(
			dto.vat_tax_id ?? dto.vatTaxId,
			dto.extra_tax_ids ?? dto.extraTaxIds,
		);
		return this.dataSource.transaction(async (manager) => {
			const entity = manager.create(InventoryServiceOrmEntity, {
				code: nextCode,
				name: dto.name,
				category: dto.category || 'Servicios Profesionales',
				billing_unit: dto.billing_unit || dto.unit || 'SERV',
				base_cost: Number(dto.base_cost ?? dto.costPrice ?? 0),
				sale_price: Number(dto.sale_price ?? dto.salePrice ?? 0),
				vat_tax_id: resolvedTaxes.vat_tax_id,
				tax_units_per_unit: Number(dto.tax_units_per_unit ?? dto.taxUnitsPerUnit ?? 1),
				estimated_duration: dto.estimated_duration || dto.estimatedDuration || 'Según alcance',
				description: dto.description || '',
				enabled: dto.enabled ?? dto.status ?? true,
				is_bulk_import: false,
				deleted: false,
				company: { id: companyId } as any,
				created_by: userId,
			});
			const saved = await manager.save(InventoryServiceOrmEntity, entity);
			await this.syncExtraTaxLinks(
				manager,
				InventoryServiceTaxOrmEntity,
				'service_id',
				saved.id,
				resolvedTaxes.extra_tax_ids,
			);
			const fresh = await manager.findOne(InventoryServiceOrmEntity, {
				where: { id: saved.id },
				relations: ['company', 'vat_tax', 'extra_tax_links', 'extra_tax_links.tax'],
			});
			return this.mapService(fresh || saved, companyId);
		});
	}

	async bulkCreateServices(
		dto: {
			services: Array<CreateInventoryServiceDto & { vat_tax?: string }>;
			fileName?: string;
			mimeType?: string;
			fileBase64?: string;
		},
		companyId: number,
		userId?: number,
		userName?: string,
	) {
		const rows = Array.isArray(dto?.services) ? dto.services : [];
		if (rows.length === 0) {
			throw new BadRequestException('Debe enviar al menos un servicio para importar.');
		}

		const result = await this.dataSource.transaction(async (manager) => {
			const serviceRepo = manager.getRepository(InventoryServiceOrmEntity);
			const catRepo = manager.getRepository(InventoryCategoryOrmEntity);
			const taxRepo = manager.getRepository(TaxOrmEntity);

			const [existingServices, categories, vatTaxes] = await Promise.all([
				serviceRepo.find({
					where: { company: { id: companyId }, deleted: false },
					select: ['id', 'code', 'name'],
				}),
				catRepo.find({
					where: { company: { id: companyId }, deleted: false, enabled: true },
					select: ['id', 'code', 'name', 'category_type'],
				}),
				taxRepo.find({
					where: { sri_tax_code: '2', status: 'ACTIVO', deleted: false },
				}),
			]);

			const usedCodes = new Set(existingServices.map((s) => (s.code || '').trim().toUpperCase()).filter(Boolean));
			const usedNames = new Set(existingServices.map((s) => (s.name || '').trim().toLowerCase()).filter(Boolean));
			const serviceCategories = categories.filter(
				(c) => !c.category_type || c.category_type === 'SERVICE' || c.category_type === 'ALL',
			);

			let maxSeq = 0;
			for (const s of existingServices) {
				const match = /^SRV-(\d+)$/i.exec((s.code || '').trim());
				if (match) {
					const num = parseInt(match[1], 10);
					if (num > maxSeq) maxSeq = num;
				}
			}
			const nextAutoCode = () => {
				do {
					maxSeq += 1;
					const candidate = `SRV-${String(maxSeq).padStart(3, '0')}`;
					if (!usedCodes.has(candidate)) {
						usedCodes.add(candidate);
						return candidate;
					}
				} while (true);
			};

			const normalizeKey = (s: string) =>
				s
					.trim()
					.normalize('NFD')
					.replace(/[\u0300-\u036f]/g, '')
					.toLowerCase();

			const resolveVatTax = (rawId?: number | null, rawLabel?: string) => {
				if (rawId) return vatTaxes.find((t) => t.id === Number(rawId)) || null;
				const key = normalizeKey(rawLabel || '');
				if (!key) return null;
				return (
					vatTaxes.find(
						(t) =>
							normalizeKey(t.description) === key ||
							normalizeKey(t.code) === key ||
							`${Number(t.percentage)}%` === key ||
							String(Number(t.percentage)) === key,
					) || null
				);
			};

			const created: any[] = [];
			const errors: Array<{ row: number; code: string; name: string; message: string }> = [];

			for (let idx = 0; idx < rows.length; idx++) {
				const row = rows[idx];
				const rowNum = idx + 1;
				const name = (row?.name || '').trim();
				const rawCode = (row?.code || '').trim().toUpperCase();

				if (!name) {
					errors.push({ row: rowNum, code: rawCode, name: '', message: 'El nombre del servicio es obligatorio.' });
					continue;
				}
				if (usedNames.has(name.toLowerCase())) {
					errors.push({ row: rowNum, code: rawCode, name, message: `Ya existe un servicio con el nombre "${name}".` });
					continue;
				}
				if (rawCode && usedCodes.has(rawCode)) {
					errors.push({ row: rowNum, code: rawCode, name, message: `Ya existe un servicio con el código "${rawCode}".` });
					continue;
				}

				const rawCat = (row?.category || '').trim();
				let categoryName = 'Servicios Profesionales';
				if (rawCat) {
					const key = normalizeKey(rawCat);
					const matchedCat = serviceCategories.find(
						(c) => normalizeKey(c.name) === key || normalizeKey(c.code) === key,
					);
					if (!matchedCat) {
						errors.push({
							row: rowNum,
							code: rawCode,
							name,
							message: `Categoría "${rawCat}" no encontrada o no aplica a Servicios.`,
						});
						continue;
					}
					categoryName = matchedCat.name;
				}

				const vatTax = resolveVatTax(row?.vat_tax_id ?? row?.vatTaxId, row?.vat_tax);
				if (!vatTax) {
					errors.push({
						row: rowNum,
						code: rawCode,
						name,
						message: 'Impuesto IVA inválido o no encontrado en el catálogo.',
					});
					continue;
				}

				const salePrice = Number(row?.sale_price ?? row?.salePrice ?? 0);
				if (!Number.isFinite(salePrice) || salePrice < 0) {
					errors.push({ row: rowNum, code: rawCode, name, message: 'El precio de venta no es válido.' });
					continue;
				}
				const baseCost = Number(row?.base_cost ?? row?.costPrice ?? 0);
				if (!Number.isFinite(baseCost) || baseCost < 0) {
					errors.push({ row: rowNum, code: rawCode, name, message: 'El costo base no es válido.' });
					continue;
				}

				const finalCode = rawCode || nextAutoCode();
				if (rawCode) usedCodes.add(rawCode);
				usedNames.add(name.toLowerCase());

				const entity = serviceRepo.create({
					code: finalCode,
					name,
					category: categoryName,
					billing_unit: (row?.billing_unit || row?.unit || 'SERV').trim() || 'SERV',
					base_cost: baseCost,
					sale_price: salePrice,
					vat_tax_id: vatTax.id,
					tax_units_per_unit: Number(row?.tax_units_per_unit ?? row?.taxUnitsPerUnit ?? 1),
					estimated_duration: (row?.estimated_duration || row?.estimatedDuration || 'Según alcance').trim(),
					description: (row?.description || '').trim(),
					enabled: row?.enabled ?? row?.status ?? true,
					is_bulk_import: true,
					deleted: false,
					company: { id: companyId } as any,
					created_by: userId,
				});
				const saved = await serviceRepo.save(entity);
				const fresh = await serviceRepo.findOne({
					where: { id: saved.id },
					relations: ['company', 'vat_tax', 'extra_tax_links', 'extra_tax_links.tax'],
				});
				created.push(this.mapService(fresh || saved, companyId));
			}

			return {
				createdCount: created.length,
				skippedCount: errors.length,
				created,
				errors,
			};
		});

		if (this.bulkImportsService) {
			await this.bulkImportsService.recordImport({
				companyId,
				module: 'INVENTORY',
				entityType: 'SERVICES',
				fileName: dto.fileName,
				mimeType: dto.mimeType,
				fileBase64: dto.fileBase64,
				totalRows: rows.length,
				createdCount: result.createdCount,
				skippedCount: result.skippedCount,
				errors: result.errors,
				createdBy: userId ?? null,
				createdUserName: userName ?? null,
			});
		}

		return result;
	}

	async updateService(id: number, companyId: number, dto: UpdateInventoryServiceDto) {
		return this.dataSource.transaction(async (manager) => {
			const existing = await manager.findOne(InventoryServiceOrmEntity, {
				where: { id, company: { id: companyId }, deleted: false },
				relations: ['company', 'extra_tax_links'],
			});
			if (!existing) throw new NotFoundException('Servicio no encontrado');

			existing.name = dto.name ?? existing.name;
			existing.category = dto.category ?? existing.category;
			existing.billing_unit = dto.billing_unit ?? dto.unit ?? existing.billing_unit;
			const baseCost = dto.base_cost ?? dto.costPrice;
			if (baseCost !== undefined) existing.base_cost = Number(baseCost);
			const salePrice = dto.sale_price ?? dto.salePrice;
			if (salePrice !== undefined) existing.sale_price = Number(salePrice);
			const nextVatInput = dto.vat_tax_id !== undefined ? dto.vat_tax_id : dto.vatTaxId;
			const nextExtraInput = dto.extra_tax_ids !== undefined ? dto.extra_tax_ids : dto.extraTaxIds;
			const existingExtraIds = Array.isArray(existing.extra_tax_links)
				? existing.extra_tax_links.map((l) => l.tax_id)
				: [];
			let finalExtraIds = existingExtraIds;
			if (nextVatInput !== undefined || nextExtraInput !== undefined) {
				const resolvedTaxes = await this.resolveInventoryTaxes(
					nextVatInput !== undefined ? nextVatInput : existing.vat_tax_id,
					nextExtraInput !== undefined ? nextExtraInput : existingExtraIds,
				);
				existing.vat_tax_id = resolvedTaxes.vat_tax_id;
				finalExtraIds = resolvedTaxes.extra_tax_ids;
			}
			const taxUnitsInput = dto.tax_units_per_unit ?? dto.taxUnitsPerUnit;
			if (taxUnitsInput !== undefined) existing.tax_units_per_unit = Number(taxUnitsInput);
			existing.estimated_duration = dto.estimated_duration ?? dto.estimatedDuration ?? existing.estimated_duration;
			existing.description = dto.description ?? existing.description;
			const statusVal = dto.enabled ?? dto.status;
			if (statusVal !== undefined) existing.enabled = statusVal;

			const saved = await manager.save(InventoryServiceOrmEntity, existing);
			if (nextVatInput !== undefined || nextExtraInput !== undefined) {
				await this.syncExtraTaxLinks(
					manager,
					InventoryServiceTaxOrmEntity,
					'service_id',
					saved.id,
					finalExtraIds,
				);
			}
			const fresh = await manager.findOne(InventoryServiceOrmEntity, {
				where: { id: saved.id },
				relations: ['company', 'vat_tax', 'extra_tax_links', 'extra_tax_links.tax'],
			});
			return this.mapService(fresh || saved, companyId);
		});
	}

	async deleteService(id: number, companyId: number) {
		await this.serviceRepo.update({ id, company: { id: companyId } }, { deleted: true, enabled: false });
		return { deleted: true, id };
	}

	private mapService(r: InventoryServiceOrmEntity, fallbackCompanyId?: number) {
		const status = r.enabled !== false;
		const { extraTaxes, extraTaxIds } = this.extractExtraTaxes(r.extra_tax_links);
		const vatTax = this.serializeTaxSummary(r.vat_tax);
		return {
			id: r.id,
			companyId: r.company?.id || fallbackCompanyId || 1,
			code: r.code,
			name: r.name,
			category: r.category || 'Servicios Generales',
			unit: r.billing_unit || 'SERV',
			billing_unit: r.billing_unit || 'SERV',
			costPrice: Number(r.base_cost || 0),
			base_cost: Number(r.base_cost || 0),
			salePrice: Number(r.sale_price || 0),
			sale_price: Number(r.sale_price || 0),
			vat_tax_id: r.vat_tax_id ?? null,
			vatTaxId: r.vat_tax_id ?? null,
			vat_tax: vatTax,
			extra_tax_ids: extraTaxIds,
			extraTaxIds: extraTaxIds,
			extra_taxes: extraTaxes,
			tax_units_per_unit: Number(r.tax_units_per_unit || 1),
			taxUnitsPerUnit: Number(r.tax_units_per_unit || 1),
			taxRate: r.vat_tax ? Number(r.vat_tax.percentage) : null,
			tax_rate: r.vat_tax ? Number(r.vat_tax.percentage) : null,
			estimatedDuration: r.estimated_duration || '',
			estimated_duration: r.estimated_duration || '',
			description: r.description || '',
			status,
			enabled: status,
			is_bulk_import: Boolean(r.is_bulk_import),
			created_at: r.created_at,
		};
	}

	// =========================================================================
	// 3. CRUD DE SUBCONTRATACIÓN / MANO DE OBRA (tab_inventory_subcontract)
	// =========================================================================
	async listSubcontracts(companyId: number) {
		const rows = await this.subcontractRepo.find({
			where: { company: { id: companyId }, deleted: false },
			relations: ['company', 'vat_tax', 'extra_tax_links', 'extra_tax_links.tax'],
			order: { id: 'DESC' },
		});
		return rows.map((r) => this.mapSubcontract(r));
	}

	async createSubcontract(dto: CreateInventorySubcontractDto, companyId: number, userId?: number) {
		const nextCode = dto.code?.trim() || (await this.generateNextCode(this.subcontractRepo, companyId, 'MO-'));
		const resolvedTaxes = await this.resolveInventoryTaxes(
			dto.vat_tax_id ?? dto.vatTaxId,
			dto.extra_tax_ids ?? dto.extraTaxIds,
		);
		return this.dataSource.transaction(async (manager) => {
			const entity = manager.create(InventorySubcontractOrmEntity, {
				code: nextCode,
				name: dto.name,
				specialty_area: dto.specialty_area || dto.specialty || 'Mano de Obra',
				contractor_name: dto.contractor_name || dto.contractorName || '',
				contractor_ruc: dto.contractor_ruc || dto.contractorTaxId || '',
				unit_measure: dto.unit_measure || dto.unit || 'HORA_HOMBRE',
				unit_cost: Number(dto.unit_cost ?? dto.unitCost ?? 0),
				suggested_price: Number(dto.suggested_price ?? dto.suggestedPrice ?? 0),
				vat_tax_id: resolvedTaxes.vat_tax_id,
				tax_units_per_unit: Number(dto.tax_units_per_unit ?? dto.taxUnitsPerUnit ?? 1),
				includes_materials: Boolean(dto.includes_materials ?? dto.includesMaterials),
				description: dto.description || '',
				enabled: dto.enabled ?? dto.status ?? true,
				is_bulk_import: false,
				deleted: false,
				company: { id: companyId } as any,
				created_by: userId,
			});
		const saved = await manager.save(InventorySubcontractOrmEntity, entity);
			await this.syncExtraTaxLinks(
				manager,
				InventorySubcontractTaxOrmEntity,
				'subcontract_id',
				saved.id,
				resolvedTaxes.extra_tax_ids,
			);
			const fresh = await manager.findOne(InventorySubcontractOrmEntity, {
				where: { id: saved.id },
				relations: ['company', 'vat_tax', 'extra_tax_links', 'extra_tax_links.tax'],
			});
			return this.mapSubcontract(fresh || saved, companyId);
		});
	}

	async bulkCreateSubcontracts(
		dto: {
			subcontracts: Array<CreateInventorySubcontractDto & { vat_tax?: string }>;
			fileName?: string;
			mimeType?: string;
			fileBase64?: string;
		},
		companyId: number,
		userId?: number,
		userName?: string,
	) {
		const rows = Array.isArray(dto?.subcontracts) ? dto.subcontracts : [];
		if (rows.length === 0) {
			throw new BadRequestException('Debe enviar al menos un registro de mano de obra o subcontrato para importar.');
		}

		const result = await this.dataSource.transaction(async (manager) => {
			const subRepo = manager.getRepository(InventorySubcontractOrmEntity);
			const catRepo = manager.getRepository(InventoryCategoryOrmEntity);
			const taxRepo = manager.getRepository(TaxOrmEntity);

			const [existingSubs, categories, vatTaxes] = await Promise.all([
				subRepo.find({
					where: { company: { id: companyId }, deleted: false },
					select: ['id', 'code', 'name'],
				}),
				catRepo.find({
					where: { company: { id: companyId }, deleted: false, enabled: true },
					select: ['id', 'code', 'name', 'category_type'],
				}),
				taxRepo.find({
					where: { sri_tax_code: '2', status: 'ACTIVO', deleted: false },
				}),
			]);

			const usedCodes = new Set(existingSubs.map((s) => (s.code || '').trim().toUpperCase()).filter(Boolean));
			const usedNames = new Set(existingSubs.map((s) => (s.name || '').trim().toLowerCase()).filter(Boolean));
			const laborCategories = categories.filter(
				(c) => !c.category_type || c.category_type === 'LABOR' || c.category_type === 'ALL',
			);

			let maxSeq = 0;
			for (const s of existingSubs) {
				const match = /^MO-(\d+)$/i.exec((s.code || '').trim());
				if (match) {
					const num = parseInt(match[1], 10);
					if (num > maxSeq) maxSeq = num;
				}
			}
			const nextAutoCode = () => {
				do {
					maxSeq += 1;
					const candidate = `MO-${String(maxSeq).padStart(3, '0')}`;
					if (!usedCodes.has(candidate)) {
						usedCodes.add(candidate);
						return candidate;
					}
				} while (true);
			};

			const normalizeKey = (s: string) =>
				s
					.trim()
					.normalize('NFD')
					.replace(/[\u0300-\u036f]/g, '')
					.toLowerCase();

			const resolveVatTax = (rawId?: number | null, rawLabel?: string) => {
				if (rawId) return vatTaxes.find((t) => t.id === Number(rawId)) || null;
				const key = normalizeKey(rawLabel || '');
				if (!key) return null;
				return (
					vatTaxes.find(
						(t) =>
							normalizeKey(t.description) === key ||
							normalizeKey(t.code) === key ||
							`${Number(t.percentage)}%` === key ||
							String(Number(t.percentage)) === key,
					) || null
				);
			};

			const created: any[] = [];
			const errors: Array<{ row: number; code: string; name: string; message: string }> = [];

			for (let idx = 0; idx < rows.length; idx++) {
				const row = rows[idx];
				const rowNum = idx + 1;
				const name = (row?.name || '').trim();
				const rawCode = (row?.code || '').trim().toUpperCase();

				if (!name) {
					errors.push({ row: rowNum, code: rawCode, name: '', message: 'El nombre del rubro es obligatorio.' });
					continue;
				}
				if (usedNames.has(name.toLowerCase())) {
					errors.push({ row: rowNum, code: rawCode, name, message: `Ya existe un rubro con el nombre "${name}".` });
					continue;
				}
				if (rawCode && usedCodes.has(rawCode)) {
					errors.push({ row: rowNum, code: rawCode, name, message: `Ya existe un rubro con el código "${rawCode}".` });
					continue;
				}

				const rawSpecialty = (row?.specialty_area || row?.specialty || '').trim();
				let specialtyName = 'Mano de Obra';
				if (rawSpecialty) {
					const key = normalizeKey(rawSpecialty);
					const matchedCat = laborCategories.find(
						(c) => normalizeKey(c.name) === key || normalizeKey(c.code) === key,
					);
					if (!matchedCat) {
						errors.push({
							row: rowNum,
							code: rawCode,
							name,
							message: `Categoría/Especialidad "${rawSpecialty}" no encontrada o no aplica a Mano de Obra.`,
						});
						continue;
					}
					specialtyName = matchedCat.name;
				}

				const vatTax = resolveVatTax(row?.vat_tax_id ?? row?.vatTaxId, row?.vat_tax);
				if (!vatTax) {
					errors.push({
						row: rowNum,
						code: rawCode,
						name,
						message: 'Impuesto IVA inválido o no encontrado en el catálogo.',
					});
					continue;
				}

				const unitCost = Number(row?.unit_cost ?? row?.unitCost ?? 0);
				if (!Number.isFinite(unitCost) || unitCost < 0) {
					errors.push({ row: rowNum, code: rawCode, name, message: 'El costo unitario no es válido.' });
					continue;
				}
				const suggestedPrice = Number(row?.suggested_price ?? row?.suggestedPrice ?? 0);
				if (!Number.isFinite(suggestedPrice) || suggestedPrice < 0) {
					errors.push({ row: rowNum, code: rawCode, name, message: 'El precio sugerido no es válido.' });
					continue;
				}

				const finalCode = rawCode || nextAutoCode();
				if (rawCode) usedCodes.add(rawCode);
				usedNames.add(name.toLowerCase());

				const entity = subRepo.create({
					code: finalCode,
					name,
					specialty_area: specialtyName,
					contractor_name: (row?.contractor_name || row?.contractorName || '').trim(),
					contractor_ruc: (row?.contractor_ruc || row?.contractorTaxId || '').trim(),
					unit_measure: (row?.unit_measure || row?.unit || 'HORA_HOMBRE').trim() || 'HORA_HOMBRE',
					unit_cost: unitCost,
					suggested_price: suggestedPrice,
					vat_tax_id: vatTax.id,
					tax_units_per_unit: Number(row?.tax_units_per_unit ?? row?.taxUnitsPerUnit ?? 1),
					includes_materials: Boolean(row?.includes_materials ?? row?.includesMaterials),
					description: (row?.description || '').trim(),
					enabled: row?.enabled ?? row?.status ?? true,
					is_bulk_import: true,
					deleted: false,
					company: { id: companyId } as any,
					created_by: userId,
				});
				const saved = await subRepo.save(entity);
				const fresh = await subRepo.findOne({
					where: { id: saved.id },
					relations: ['company', 'vat_tax', 'extra_tax_links', 'extra_tax_links.tax'],
				});
				created.push(this.mapSubcontract(fresh || saved, companyId));
			}

			return {
				createdCount: created.length,
				skippedCount: errors.length,
				created,
				errors,
			};
		});

		if (this.bulkImportsService) {
			await this.bulkImportsService.recordImport({
				companyId,
				module: 'INVENTORY',
				entityType: 'SUBCONTRACTS',
				fileName: dto.fileName,
				mimeType: dto.mimeType,
				fileBase64: dto.fileBase64,
				totalRows: rows.length,
				createdCount: result.createdCount,
				skippedCount: result.skippedCount,
				errors: result.errors,
				createdBy: userId ?? null,
				createdUserName: userName ?? null,
			});
		}

		return result;
	}

	async updateSubcontract(id: number, companyId: number, dto: UpdateInventorySubcontractDto) {
		return this.dataSource.transaction(async (manager) => {
			const existing = await manager.findOne(InventorySubcontractOrmEntity, {
				where: { id, company: { id: companyId }, deleted: false },
				relations: ['company', 'extra_tax_links'],
			});
			if (!existing) throw new NotFoundException('Registro de subcontratación / mano de obra no encontrado');

			existing.name = dto.name ?? existing.name;
			existing.specialty_area = dto.specialty_area ?? dto.specialty ?? existing.specialty_area;
			existing.contractor_name = dto.contractor_name ?? dto.contractorName ?? existing.contractor_name;
			existing.contractor_ruc = dto.contractor_ruc ?? dto.contractorTaxId ?? existing.contractor_ruc;
			existing.unit_measure = dto.unit_measure ?? dto.unit ?? existing.unit_measure;
			const unitCost = dto.unit_cost ?? dto.unitCost;
			if (unitCost !== undefined) existing.unit_cost = Number(unitCost);
			const suggestedPrice = dto.suggested_price ?? dto.suggestedPrice;
			if (suggestedPrice !== undefined) existing.suggested_price = Number(suggestedPrice);
			const nextVatInput = dto.vat_tax_id !== undefined ? dto.vat_tax_id : dto.vatTaxId;
			const nextExtraInput = dto.extra_tax_ids !== undefined ? dto.extra_tax_ids : dto.extraTaxIds;
			const existingExtraIds = Array.isArray(existing.extra_tax_links)
				? existing.extra_tax_links.map((l) => l.tax_id)
				: [];
			let finalExtraIds = existingExtraIds;
			if (nextVatInput !== undefined || nextExtraInput !== undefined) {
				const resolvedTaxes = await this.resolveInventoryTaxes(
					nextVatInput !== undefined ? nextVatInput : existing.vat_tax_id,
					nextExtraInput !== undefined ? nextExtraInput : existingExtraIds,
				);
				existing.vat_tax_id = resolvedTaxes.vat_tax_id;
				finalExtraIds = resolvedTaxes.extra_tax_ids;
			}
			const taxUnitsInput = dto.tax_units_per_unit ?? dto.taxUnitsPerUnit;
			if (taxUnitsInput !== undefined) existing.tax_units_per_unit = Number(taxUnitsInput);
			const incMat = dto.includes_materials ?? dto.includesMaterials;
			if (incMat !== undefined) existing.includes_materials = Boolean(incMat);
			existing.description = dto.description ?? existing.description;
			const statusVal = dto.enabled ?? dto.status;
			if (statusVal !== undefined) existing.enabled = statusVal;

			const saved = await manager.save(InventorySubcontractOrmEntity, existing);
			if (nextVatInput !== undefined || nextExtraInput !== undefined) {
				await this.syncExtraTaxLinks(
					manager,
					InventorySubcontractTaxOrmEntity,
					'subcontract_id',
					saved.id,
					finalExtraIds,
				);
			}
			const fresh = await manager.findOne(InventorySubcontractOrmEntity, {
				where: { id: saved.id },
				relations: ['company', 'vat_tax', 'extra_tax_links', 'extra_tax_links.tax'],
			});
			return this.mapSubcontract(fresh || saved, companyId);
		});
	}

	async deleteSubcontract(id: number, companyId: number) {
		await this.subcontractRepo.update({ id, company: { id: companyId } }, { deleted: true, enabled: false });
		return { deleted: true, id };
	}

	private mapSubcontract(r: InventorySubcontractOrmEntity, fallbackCompanyId?: number) {
		const status = r.enabled !== false;
		const { extraTaxes, extraTaxIds } = this.extractExtraTaxes(r.extra_tax_links);
		const vatTax = this.serializeTaxSummary(r.vat_tax);
		return {
			id: r.id,
			companyId: r.company?.id || fallbackCompanyId || 1,
			code: r.code,
			name: r.name,
			specialty: r.specialty_area || 'Mano de Obra',
			specialty_area: r.specialty_area || 'Mano de Obra',
			contractorName: r.contractor_name || '',
			contractor_name: r.contractor_name || '',
			contractorTaxId: r.contractor_ruc || '',
			contractor_ruc: r.contractor_ruc || '',
			unit: r.unit_measure || 'HORA_HOMBRE',
			unit_measure: r.unit_measure || 'HORA_HOMBRE',
			unitCost: Number(r.unit_cost || 0),
			unit_cost: Number(r.unit_cost || 0),
			suggestedPrice: Number(r.suggested_price || 0),
			suggested_price: Number(r.suggested_price || 0),
			vat_tax_id: r.vat_tax_id ?? null,
			vatTaxId: r.vat_tax_id ?? null,
			vat_tax: vatTax,
			extra_tax_ids: extraTaxIds,
			extraTaxIds: extraTaxIds,
			extra_taxes: extraTaxes,
			tax_units_per_unit: Number(r.tax_units_per_unit || 1),
			taxUnitsPerUnit: Number(r.tax_units_per_unit || 1),
			taxRate: r.vat_tax ? Number(r.vat_tax.percentage) : null,
			tax_rate: r.vat_tax ? Number(r.vat_tax.percentage) : null,
			includesMaterials: Boolean(r.includes_materials),
			includes_materials: Boolean(r.includes_materials),
			description: r.description || '',
			status,
			enabled: status,
			is_bulk_import: Boolean(r.is_bulk_import),
			created_at: r.created_at,
		};
	}

	// =========================================================================
	// 4. CRUD DE CATEGORÍAS (tab_inventory_category / tab_product_categories)
	// =========================================================================
	async listCategories(companyId: number, type?: string) {
		const qb = this.categoryRepo
			.createQueryBuilder('c')
			.where('c.company_id = :companyId AND c.deleted = false', { companyId })
			.orderBy('c.name', 'ASC');

		if (type && type.trim()) {
			const cleanType = type.trim().toUpperCase();
			qb.andWhere('(c.category_type = :cleanType OR c.category_type = :allType)', {
				cleanType,
				allType: 'ALL',
			});
		}

		const rows = await qb.getMany();
		return rows.map((r) => ({
			id: r.id,
			code: r.code,
			name: r.name,
			categoryType: r.category_type || 'ALL',
			category_type: r.category_type || 'ALL',
			description: r.description || '',
			enabled: r.enabled !== false,
			status: r.enabled !== false,
			is_bulk_import: Boolean(r.is_bulk_import),
			companyId,
			created_at: r.created_at,
		}));
	}

	async createCategory(dto: CreateInventoryCategoryDto, companyId: number, userId?: number) {
		const nextCode = await this.generateNextCode(this.categoryRepo, companyId, 'CAT-');
		const categoryType = this.normalizeCategoryType(dto.category_type || dto.categoryType || 'PRODUCT');
		if (!categoryType) {
			throw new BadRequestException('Tipo inválido. Usa PRODUCT, SERVICE o LABOR.');
		}

		const entity = this.categoryRepo.create({
			code: nextCode,
			name: dto.name.trim(),
			category_type: categoryType,
			description: dto.description || '',
			enabled: true,
			is_bulk_import: false,
			deleted: false,
			company: { id: companyId } as any,
			created_by: userId,
		});
		const saved = await this.categoryRepo.save(entity);
		return {
			id: saved.id,
			code: saved.code,
			name: saved.name,
			categoryType: saved.category_type,
			category_type: saved.category_type,
			description: saved.description || '',
			enabled: saved.enabled !== false,
			status: saved.enabled !== false,
			is_bulk_import: Boolean(saved.is_bulk_import),
			companyId,
			created_at: saved.created_at,
		};
	}

	private normalizeCategoryType(raw?: string): string | null {
		const val = (raw || '')
			.trim()
			.normalize('NFD')
			.replace(/[\u0300-\u036f]/g, '')
			.toUpperCase();
		if (
			[
				'PRODUCT',
				'PRODUCTO',
				'PRODUCTOS',
				'ARTICULO',
				'ARTICULOS',
				'ARTICULOS / PRODUCTOS',
				'ARTICULOS Y PRODUCTOS',
				'ITEM',
			].includes(val)
		) {
			return 'PRODUCT';
		}
		if (['SERVICE', 'SERVICIO', 'SERVICIOS'].includes(val)) return 'SERVICE';
		if (
			[
				'LABOR',
				'MANO DE OBRA',
				'SUBCONTRATO',
				'SUBCONTRATACION',
				'MANO DE OBRA / SUBCONTRATACION',
				'MANO DE OBRA Y SUBCONTRATACION',
			].includes(val)
		) {
			return 'LABOR';
		}
		return null;
	}

	async bulkCreateCategories(
		dto: {
			categories: CreateInventoryCategoryDto[];
			fileName?: string;
			mimeType?: string;
			fileBase64?: string;
		},
		companyId: number,
		userId?: number,
		userName?: string,
	) {
		const rows = Array.isArray(dto?.categories) ? dto.categories : [];
		if (rows.length === 0) {
			throw new BadRequestException('Debe enviar al menos una categoría para importar.');
		}

		const result = await this.dataSource.transaction(async (manager) => {
			const repo = manager.getRepository(InventoryCategoryOrmEntity);
			const existing = await repo.find({
				where: { company: { id: companyId }, deleted: false },
				select: ['id', 'code', 'name'],
			});

			const usedCodes = new Set(existing.map((c) => (c.code || '').trim().toUpperCase()).filter(Boolean));
			const usedNames = new Set(existing.map((c) => (c.name || '').trim().toLowerCase()).filter(Boolean));

			let maxSeq = 0;
			for (const c of existing) {
				const match = /^CAT-(\d+)$/i.exec((c.code || '').trim());
				if (match) {
					const num = parseInt(match[1], 10);
					if (num > maxSeq) maxSeq = num;
				}
			}

			const nextAutoCode = () => {
				do {
					maxSeq += 1;
					const candidate = `CAT-${String(maxSeq).padStart(3, '0')}`;
					if (!usedCodes.has(candidate)) {
						usedCodes.add(candidate);
						return candidate;
					}
				} while (true);
			};

			const created: any[] = [];
			const errors: Array<{ row: number; code: string; name: string; message: string }> = [];

			for (let idx = 0; idx < rows.length; idx++) {
				const item = rows[idx];
				const rowNum = idx + 1;
				const name = (item?.name || '').trim();
				const rawCode = (item?.code || '').trim().toUpperCase();
				const categoryType = this.normalizeCategoryType(item?.category_type || item?.categoryType);

				if (!name) {
					errors.push({ row: rowNum, code: rawCode, name: '', message: 'El nombre es obligatorio.' });
					continue;
				}
				if (!categoryType) {
					errors.push({
						row: rowNum,
						code: rawCode,
						name,
						message: 'Tipo inválido. Usa PRODUCT, SERVICE, LABOR o ALL.',
					});
					continue;
				}
				if (usedNames.has(name.toLowerCase())) {
					errors.push({
						row: rowNum,
						code: rawCode,
						name,
						message: `Ya existe una categoría con el nombre "${name}".`,
					});
					continue;
				}
				if (rawCode && usedCodes.has(rawCode)) {
					errors.push({
						row: rowNum,
						code: rawCode,
						name,
						message: `Ya existe una categoría con el código "${rawCode}".`,
					});
					continue;
				}

				const finalCode = rawCode || nextAutoCode();
				if (rawCode) usedCodes.add(rawCode);
				usedNames.add(name.toLowerCase());

				const entity = repo.create({
					code: finalCode,
					name,
					category_type: categoryType,
					description: (item?.description || '').trim(),
					enabled: true,
					is_bulk_import: true,
					deleted: false,
					company: { id: companyId } as any,
					created_by: userId,
				});
				const saved = await repo.save(entity);
				created.push({
					id: saved.id,
					code: saved.code,
					name: saved.name,
					categoryType: saved.category_type,
					category_type: saved.category_type,
					description: saved.description || '',
					enabled: saved.enabled !== false,
					status: saved.enabled !== false,
					is_bulk_import: Boolean(saved.is_bulk_import),
					companyId,
					created_at: saved.created_at,
				});
			}

			return {
				createdCount: created.length,
				skippedCount: errors.length,
				created,
				errors,
			};
		});

		if (this.bulkImportsService) {
			await this.bulkImportsService.recordImport({
				companyId,
				module: 'INVENTORY',
				entityType: 'CATEGORIES',
				fileName: dto.fileName,
				mimeType: dto.mimeType,
				fileBase64: dto.fileBase64,
				totalRows: rows.length,
				createdCount: result.createdCount,
				skippedCount: result.skippedCount,
				errors: result.errors,
				createdBy: userId ?? null,
				createdUserName: userName ?? null,
			});
		}

		return result;
	}

	async updateCategory(id: number, companyId: number, dto: UpdateInventoryCategoryDto) {
		const existing = await this.categoryRepo.findOne({
			where: { id, company: { id: companyId }, deleted: false },
		});
		if (!existing) throw new NotFoundException('Categoría no encontrada');

		if (dto.code) existing.code = dto.code.trim();
		if (dto.name) existing.name = dto.name.trim();
		const catType = dto.category_type || dto.categoryType;
		if (catType) existing.category_type = catType.trim().toUpperCase();
		if (dto.description !== undefined) existing.description = dto.description;
		const statusVal = dto.enabled ?? dto.status ?? dto.ind_active;
		if (statusVal !== undefined) existing.enabled = statusVal;

		const saved = await this.categoryRepo.save(existing);
		return {
			id: saved.id,
			code: saved.code,
			name: saved.name,
			categoryType: saved.category_type,
			category_type: saved.category_type,
			description: saved.description || '',
			enabled: saved.enabled !== false,
			status: saved.enabled !== false,
			is_bulk_import: Boolean(saved.is_bulk_import),
			companyId,
			created_at: saved.created_at,
		};
	}

	async deleteCategory(id: number, companyId: number) {
		// Validar que la categoría no esté en uso por artículos
		const inUseUnified = await this.unifiedItemRepo.count({
			where: { product_category_id: id, company: { id: companyId }, deleted: false },
		});
		const inUseLegacy = await this.itemRepo.count({
			where: { category_id: id, company: { id: companyId }, deleted: false },
		});

		if (inUseUnified > 0 || inUseLegacy > 0) {
			throw new BadRequestException('No se puede eliminar la categoría porque está asociada a uno o más artículos.');
		}

		await this.categoryRepo.update({ id, company: { id: companyId } }, { deleted: true, enabled: false });
		return { deleted: true, id };
	}

	// =========================================================================
	// 5. CRUD DE BODEGAS (tab_inventory_warehouse / tab_warehouses)
	// =========================================================================
	async listWarehouses(companyId: number) {
		const rows = await this.warehouseRepo.find({
			where: { company: { id: companyId }, deleted: false },
			order: { is_default: 'DESC', name: 'ASC' },
		});
		return rows.map((r) => ({
			id: r.id,
			code: r.code,
			name: r.name,
			address: r.address || '',
			responsible: r.responsible || '',
			phone: r.phone || '',
			branchId: r.branch_id,
			branch_id: r.branch_id,
			isDefault: Boolean(r.is_default),
			is_default: Boolean(r.is_default),
			enabled: r.enabled !== false,
			status: r.enabled !== false,
			is_bulk_import: Boolean(r.is_bulk_import),
			companyId,
			created_at: r.created_at,
		}));
	}

	async createWarehouse(dto: CreateInventoryWarehouseDto, companyId: number, userId?: number) {
		return await this.dataSource.transaction(async (manager) => {
			const nextCode = dto.code?.trim() || (await this.generateNextCode(this.warehouseRepo, companyId, 'BOD-'));
			const isDefault = dto.is_default ?? dto.isDefault ?? false;

			if (isDefault) {
				await manager.update(InventoryWarehouseOrmEntity, { company: { id: companyId } }, { is_default: false });
			}

			const entity = manager.create(InventoryWarehouseOrmEntity, {
				code: nextCode,
				name: dto.name.trim(),
				address: dto.address || '',
				responsible: dto.responsible || '',
				phone: dto.phone || '',
				branch_id: dto.branch_id ?? dto.branchId,
				is_default: isDefault,
				enabled: (dto.enabled ?? dto.status ?? dto.ind_active) !== false,
				is_bulk_import: false,
				deleted: false,
				company: { id: companyId } as any,
				created_by: userId,
			});
			const saved = await manager.save(InventoryWarehouseOrmEntity, entity);
			return {
				id: saved.id,
				code: saved.code,
				name: saved.name,
				address: saved.address || '',
				responsible: saved.responsible || '',
				phone: saved.phone || '',
				branchId: saved.branch_id,
				branch_id: saved.branch_id,
				isDefault: Boolean(saved.is_default),
				is_default: Boolean(saved.is_default),
				enabled: saved.enabled !== false,
				status: saved.enabled !== false,
				is_bulk_import: Boolean(saved.is_bulk_import),
				companyId,
				created_at: saved.created_at,
			};
		});
	}

	async bulkCreateWarehouses(
		dto: {
			warehouses: CreateInventoryWarehouseDto[];
			fileName?: string;
			mimeType?: string;
			fileBase64?: string;
		},
		companyId: number,
		userId?: number,
		userName?: string,
	) {
		const rows = Array.isArray(dto?.warehouses) ? dto.warehouses : [];
		if (rows.length === 0) {
			throw new BadRequestException('Debe enviar al menos una bodega para importar.');
		}

		const result = await this.dataSource.transaction(async (manager) => {
			const repo = manager.getRepository(InventoryWarehouseOrmEntity);
			const existing = await repo.find({
				where: { company: { id: companyId }, deleted: false },
				select: ['id', 'code', 'name'],
			});

			const usedCodes = new Set(existing.map((w) => (w.code || '').trim().toUpperCase()).filter(Boolean));
			const usedNames = new Set(existing.map((w) => (w.name || '').trim().toLowerCase()).filter(Boolean));

			let maxSeq = 0;
			for (const w of existing) {
				const match = /^BOD-(\d+)$/i.exec((w.code || '').trim());
				if (match) {
					const num = parseInt(match[1], 10);
					if (num > maxSeq) maxSeq = num;
				}
			}

			const nextAutoCode = () => {
				do {
					maxSeq += 1;
					const candidate = `BOD-${String(maxSeq).padStart(3, '0')}`;
					if (!usedCodes.has(candidate)) {
						usedCodes.add(candidate);
						return candidate;
					}
				} while (true);
			};

			const created: any[] = [];
			const errors: Array<{ row: number; code: string; name: string; message: string }> = [];

			for (let idx = 0; idx < rows.length; idx++) {
				const item = rows[idx];
				const rowNum = idx + 1;
				const name = (item?.name || '').trim();
				const rawCode = (item?.code || '').trim().toUpperCase();

				if (!name) {
					errors.push({ row: rowNum, code: rawCode, name: '', message: 'El nombre de la bodega es obligatorio.' });
					continue;
				}
				if (usedNames.has(name.toLowerCase())) {
					errors.push({
						row: rowNum,
						code: rawCode,
						name,
						message: `Ya existe una bodega con el nombre "${name}".`,
					});
					continue;
				}
				if (rawCode && usedCodes.has(rawCode)) {
					errors.push({
						row: rowNum,
						code: rawCode,
						name,
						message: `Ya existe una bodega con el código "${rawCode}".`,
					});
					continue;
				}

				const finalCode = rawCode || nextAutoCode();
				if (rawCode) usedCodes.add(rawCode);
				usedNames.add(name.toLowerCase());

				const entity = repo.create({
					code: finalCode,
					name,
					address: (item?.address || '').trim(),
					responsible: (item?.responsible || '').trim(),
					phone: (item?.phone || '').trim(),
					branch_id: item?.branch_id ?? item?.branchId,
					is_default: false,
					enabled: true,
					is_bulk_import: true,
					deleted: false,
					company: { id: companyId } as any,
					created_by: userId,
				});
				const saved = await repo.save(entity);
				created.push({
					id: saved.id,
					code: saved.code,
					name: saved.name,
					address: saved.address || '',
					responsible: saved.responsible || '',
					phone: saved.phone || '',
					branchId: saved.branch_id,
					branch_id: saved.branch_id,
					isDefault: Boolean(saved.is_default),
					is_default: Boolean(saved.is_default),
					enabled: saved.enabled !== false,
					status: saved.enabled !== false,
					is_bulk_import: Boolean(saved.is_bulk_import),
					companyId,
					created_at: saved.created_at,
				});
			}

			return {
				createdCount: created.length,
				skippedCount: errors.length,
				created,
				errors,
			};
		});

		if (this.bulkImportsService) {
			await this.bulkImportsService.recordImport({
				companyId,
				module: 'INVENTORY',
				entityType: 'WAREHOUSES',
				fileName: dto.fileName,
				mimeType: dto.mimeType,
				fileBase64: dto.fileBase64,
				totalRows: rows.length,
				createdCount: result.createdCount,
				skippedCount: result.skippedCount,
				errors: result.errors,
				createdBy: userId ?? null,
				createdUserName: userName ?? null,
			});
		}

		return result;
	}

	async updateWarehouse(id: number, companyId: number, dto: UpdateInventoryWarehouseDto) {
		return await this.dataSource.transaction(async (manager) => {
			const existing = await manager.findOne(InventoryWarehouseOrmEntity, {
				where: { id, company: { id: companyId }, deleted: false },
			});
			if (!existing) throw new NotFoundException('Bodega no encontrada');

			const isDefault = dto.is_default ?? dto.isDefault;
			if (isDefault) {
				await manager.update(InventoryWarehouseOrmEntity, { company: { id: companyId } }, { is_default: false });
				existing.is_default = true;
			} else if (isDefault !== undefined) {
				existing.is_default = false;
			}

			if (dto.code) existing.code = dto.code.trim();
			if (dto.name) existing.name = dto.name.trim();
			if (dto.address !== undefined) existing.address = dto.address;
			if (dto.responsible !== undefined) existing.responsible = dto.responsible;
			if (dto.phone !== undefined) existing.phone = dto.phone;
			const branchId = dto.branch_id ?? dto.branchId;
			if (branchId !== undefined) existing.branch_id = branchId;
			const enabledVal = dto.enabled ?? dto.status ?? dto.ind_active;
			if (enabledVal !== undefined) existing.enabled = Boolean(enabledVal);

			const saved = await manager.save(InventoryWarehouseOrmEntity, existing);
			return {
				id: saved.id,
				code: saved.code,
				name: saved.name,
				address: saved.address || '',
				responsible: saved.responsible || '',
				phone: saved.phone || '',
				branchId: saved.branch_id,
				branch_id: saved.branch_id,
				isDefault: Boolean(saved.is_default),
				is_default: Boolean(saved.is_default),
				enabled: saved.enabled !== false,
				status: saved.enabled !== false,
				is_bulk_import: Boolean(saved.is_bulk_import),
				companyId,
				created_at: saved.created_at,
			};
		});
	}

	async deleteWarehouse(id: number, companyId: number) {
		// Validar que la bodega no tenga movimientos históricos
		const movementsCount = await this.movementRepo.count({
			where: { warehouse: { id }, company: { id: companyId } },
		});
		if (movementsCount > 0) {
			throw new BadRequestException('No se puede eliminar la bodega porque tiene movimientos históricos registrados. Puedes desactivarla.');
		}

		await this.warehouseRepo.update({ id, company: { id: companyId } }, { deleted: true, enabled: false });
		return { deleted: true, id };
	}

	// =========================================================================
	// 6. MOTOR CENTRAL DE INVENTARIOS (InventoryService Core Engine)
	// =========================================================================

	/**
	 * Cálculo del costo promedio ponderado individual por producto y bodega
	 */
	calculateAverageCost(
		currentStock: Decimal,
		currentAvgCost: Decimal,
		entryQty: Decimal,
		entryUnitCost: Decimal,
	): Decimal {
		const newStock = currentStock.plus(entryQty);
		if (newStock.lessThanOrEqualTo(0)) {
			return entryUnitCost;
		}
		const currentTotal = currentStock.times(currentAvgCost);
		const entryTotal = entryQty.times(entryUnitCost);
		return currentTotal.plus(entryTotal).dividedBy(newStock);
	}

	/**
	 * Registra una entrada física de inventario (IN) y actualiza el saldo de manera atómica
	 */
	async registerEntry(
		params: {
			companyId: number;
			warehouseId: number;
			productId: number;
			quantity: number;
			unitCost?: number;
			movementReason: 'OPENING' | 'PURCHASE' | 'CUSTOMER_RETURN' | 'ADJUSTMENT' | 'TRANSFER' | 'REVERSAL';
			collectionOriginId?: string;
			collectionOriginName?: string;
			collectionOriginDocument?: string;
			movementGroupId?: string;
			idempotencyKey?: string;
			reversalOfMovementId?: number;
			createdUserId?: number;
		},
		externalManager?: EntityManager,
	): Promise<InventoryMovementOrmEntity> {
		const run = async (manager: EntityManager) => {
			// 1. Idempotencia: evitar operaciones duplicadas
			if (params.idempotencyKey) {
				const existing = await manager.findOne(InventoryMovementOrmEntity, {
					where: { idempotency_key: params.idempotencyKey, company: { id: params.companyId } },
				});
				if (existing) return existing;
			}

			// 2. Validar artículo
			let product = await manager.findOne(ItemOrmEntity, {
				where: { id: params.productId, company: { id: params.companyId }, deleted: false },
			});
			if (!product) {
				const legacyItem = await manager.findOne(InventoryItemOrmEntity, {
					where: { id: params.productId, company: { id: params.companyId }, deleted: false },
				});
				if (legacyItem) {
					await this.ensureItemInUnified(manager, legacyItem, params.companyId);
					product = await manager.findOne(ItemOrmEntity, {
						where: { id: legacyItem.id, company: { id: params.companyId }, deleted: false },
					});
				}
			}
			if (!product) {
				throw new NotFoundException(`El concepto ID ${params.productId} no existe en la empresa.`);
			}
			if (product.item_type !== 'PRODUCT') {
				throw new BadRequestException(`El concepto "${product.name}" es de tipo ${product.item_type} y no controla inventario físico.`);
			}

			// 3. Validar bodega
			const warehouse = await manager.findOne(InventoryWarehouseOrmEntity, {
				where: { id: params.warehouseId, company: { id: params.companyId }, deleted: false },
			});
			if (!warehouse) {
				throw new NotFoundException(`La bodega ID ${params.warehouseId} no existe en la empresa.`);
			}
			if (!warehouse.enabled) {
				throw new BadRequestException(`La bodega "${warehouse.name}" está inactiva y no admite operaciones.`);
			}

			const entryQty = new Decimal(params.quantity);
			if (entryQty.lessThanOrEqualTo(0)) {
				throw new BadRequestException('La cantidad de entrada debe ser mayor a cero.');
			}
			const entryUnitCost = new Decimal(params.unitCost != null ? params.unitCost : Number(product.purchase_price || 0));

			// 4. Bloqueo pesimista del saldo con SELECT ... FOR UPDATE
			let balance = await manager
				.createQueryBuilder(InventoryBalanceOrmEntity, 'b')
				.setLock('pessimistic_write')
				.where('b.company_id = :companyId AND b.warehouse_id = :warehouseId AND b.product_id = :productId', {
					companyId: params.companyId,
					warehouseId: params.warehouseId,
					productId: params.productId,
				})
				.getOne();

			if (!balance) {
				balance = manager.create(InventoryBalanceOrmEntity, {
					company: { id: params.companyId } as any,
					warehouse: { id: params.warehouseId } as any,
					product: { id: params.productId } as any,
					stock: 0,
					reserved_stock: 0,
					average_cost: 0,
				});
			}

			const currentStock = new Decimal(balance.stock || 0);
			const currentAvgCost = new Decimal(balance.average_cost || 0);

			const newStock = currentStock.plus(entryQty);
			const newAvgCost = this.calculateAverageCost(currentStock, currentAvgCost, entryQty, entryUnitCost);

			balance.stock = newStock.toDecimalPlaces(6, Decimal.ROUND_HALF_UP).toNumber();
			balance.average_cost = newAvgCost.toDecimalPlaces(6, Decimal.ROUND_HALF_UP).toNumber();
			await manager.save(InventoryBalanceOrmEntity, balance);

			// 5. Insertar movimiento inmutable en Kardex
			const movement = manager.create(InventoryMovementOrmEntity, {
				company: { id: params.companyId } as any,
				warehouse: { id: params.warehouseId } as any,
				product: { id: params.productId } as any,
				product_code: product.code,
				product_name: product.name,
				movement_type: 'IN',
				movement_reason: params.movementReason,
				quantity: entryQty.toDecimalPlaces(6, Decimal.ROUND_HALF_UP).toNumber(),
				unit_cost: entryUnitCost.toDecimalPlaces(6, Decimal.ROUND_HALF_UP).toNumber(),
				total_cost: entryQty.times(entryUnitCost).toDecimalPlaces(6, Decimal.ROUND_HALF_UP).toNumber(),
				stock_after: balance.stock,
				collection_origin_id: params.collectionOriginId,
				collection_origin_name: params.collectionOriginName,
				collection_origin_document: params.collectionOriginDocument,
				movement_group_id: params.movementGroupId,
				idempotency_key: params.idempotencyKey,
				reversal_of_movement_id: params.reversalOfMovementId,
				created_user_id: params.createdUserId,
			});

			const savedMovement = await manager.save(InventoryMovementOrmEntity, movement);

			// Sincronizar stock_current y cost_price en tab_inventory_item y tab_items.
			// Sin try/catch: si fallan, la transacción queda abortada y el error real debe propagarse.
			// El código evita tocar un artículo legacy distinto que comparta el id con este concepto.
			await manager.query(`
				UPDATE tab_inventory_item
				SET stock_current = stock_current + $1,
				    cost_price = $2
				WHERE id = $3 AND company_id = $4 AND code = $5
			`, [entryQty.toNumber(), balance.average_cost, params.productId, params.companyId, product.code]);

			await manager.query(`
				UPDATE tab_items
				SET purchase_price = $1
				WHERE id = $2 AND company_id = $3
			`, [balance.average_cost, params.productId, params.companyId]);

			return savedMovement;
		};

		if (externalManager) {
			return await run(externalManager);
		}
		return await this.dataSource.transaction(run);
	}

	/**
	 * Registra una salida física de inventario (OUT) y descuenta el saldo de manera atómica
	 */
	async registerExit(
		params: {
			companyId: number;
			warehouseId: number;
			productId: number;
			quantity: number;
			unitCost?: number;
			movementReason: 'SALE' | 'SUPPLIER_RETURN' | 'ADJUSTMENT' | 'TRANSFER' | 'REVERSAL';
			collectionOriginId?: string;
			collectionOriginName?: string;
			collectionOriginDocument?: string;
			movementGroupId?: string;
			idempotencyKey?: string;
			reversalOfMovementId?: number;
			createdUserId?: number;
		},
		externalManager?: EntityManager,
	): Promise<InventoryMovementOrmEntity> {
		const run = async (manager: EntityManager) => {
			// 1. Idempotencia
			if (params.idempotencyKey) {
				const existing = await manager.findOne(InventoryMovementOrmEntity, {
					where: { idempotency_key: params.idempotencyKey, company: { id: params.companyId } },
				});
				if (existing) return existing;
			}

			// 2. Validar artículo
			let product = await manager.findOne(ItemOrmEntity, {
				where: { id: params.productId, company: { id: params.companyId }, deleted: false },
			});
			if (!product) {
				const legacyItem = await manager.findOne(InventoryItemOrmEntity, {
					where: { id: params.productId, company: { id: params.companyId }, deleted: false },
				});
				if (legacyItem) {
					await this.ensureItemInUnified(manager, legacyItem, params.companyId);
					product = await manager.findOne(ItemOrmEntity, {
						where: { id: legacyItem.id, company: { id: params.companyId }, deleted: false },
					});
				}
			}
			if (!product) {
				throw new NotFoundException(`El concepto ID ${params.productId} no existe en la empresa.`);
			}
			if (product.item_type !== 'PRODUCT') {
				throw new BadRequestException(`El concepto "${product.name}" es de tipo ${product.item_type} y no controla inventario.`);
			}

			// 3. Validar bodega
			const warehouse = await manager.findOne(InventoryWarehouseOrmEntity, {
				where: { id: params.warehouseId, company: { id: params.companyId }, deleted: false },
			});
			if (!warehouse) {
				throw new NotFoundException(`La bodega ID ${params.warehouseId} no existe en la empresa.`);
			}
			if (!warehouse.enabled) {
				throw new BadRequestException(`La bodega "${warehouse.name}" está inactiva y no admite operaciones.`);
			}

			// Una cantidad negativa o cero se rechaza (no se convierte a positiva): una salida siempre es mayor a cero.
			if (!Number.isFinite(Number(params.quantity)) || Number(params.quantity) <= 0) {
				throw new BadRequestException('La cantidad de salida debe ser mayor a cero.');
			}
			const exitQty = new Decimal(params.quantity);

			// 4. Bloqueo pesimista del saldo con SELECT ... FOR UPDATE
			const balance = await manager
				.createQueryBuilder(InventoryBalanceOrmEntity, 'b')
				.setLock('pessimistic_write')
				.where('b.company_id = :companyId AND b.warehouse_id = :warehouseId AND b.product_id = :productId', {
					companyId: params.companyId,
					warehouseId: params.warehouseId,
					productId: params.productId,
				})
				.getOne();

			const currentStock = new Decimal(balance?.stock || 0);
			const reservedStock = new Decimal(balance?.reserved_stock || 0);
			const availableStock = currentStock.minus(reservedStock);

			// 5. Validar disponibilidad (no permitir stock negativo)
			if (availableStock.lessThan(exitQty)) {
				throw new BadRequestException(
					`Stock insuficiente para "${product.name}" (${product.code}) en la bodega "${warehouse.name}". Disponible: ${availableStock.toFixed(2)}, Requerido: ${exitQty.toFixed(2)}`,
				);
			}

			const newStock = currentStock.minus(exitQty);
			if (newStock.isNegative()) {
				throw new BadRequestException('La operación generaría un stock negativo en bodega, lo cual está prohibido.');
			}

			const costToUse = params.unitCost != null
				? new Decimal(params.unitCost)
				: new Decimal(balance?.average_cost || 0);

			if (balance) {
				balance.stock = newStock.toDecimalPlaces(6, Decimal.ROUND_HALF_UP).toNumber();
				await manager.save(InventoryBalanceOrmEntity, balance);
			}

			// 6. Insertar movimiento en Kardex: cantidad con signo negativo, costos en positivo
			const movement = manager.create(InventoryMovementOrmEntity, {
				company: { id: params.companyId } as any,
				warehouse: { id: params.warehouseId } as any,
				product: { id: params.productId } as any,
				product_code: product.code,
				product_name: product.name,
				movement_type: 'OUT',
				movement_reason: params.movementReason,
				quantity: exitQty.negated().toDecimalPlaces(6, Decimal.ROUND_HALF_UP).toNumber(),
				unit_cost: costToUse.toDecimalPlaces(6, Decimal.ROUND_HALF_UP).toNumber(),
				total_cost: exitQty.times(costToUse).toDecimalPlaces(6, Decimal.ROUND_HALF_UP).toNumber(),
				stock_after: balance ? balance.stock : 0,
				collection_origin_id: params.collectionOriginId,
				collection_origin_name: params.collectionOriginName,
				collection_origin_document: params.collectionOriginDocument,
				movement_group_id: params.movementGroupId,
				idempotency_key: params.idempotencyKey,
				reversal_of_movement_id: params.reversalOfMovementId,
				created_user_id: params.createdUserId,
			});

			const savedMovement = await manager.save(InventoryMovementOrmEntity, movement);

			// Sincronizar descuento de stock_current en tab_inventory_item.
			// Sin try/catch: si falla, la transacción queda abortada y el error real debe propagarse.
			await manager.query(`
				UPDATE tab_inventory_item
				SET stock_current = GREATEST(0, stock_current - $1)
				WHERE id = $2 AND company_id = $3 AND code = $4
			`, [exitQty.toNumber(), params.productId, params.companyId, product.code]);

			return savedMovement;
		};

		if (externalManager) {
			return await run(externalManager);
		}
		return await this.dataSource.transaction(run);
	}

	/**
	 * Registra una transferencia entre bodegas dentro de la misma transacción atómica
	 */
	async registerTransfer(
		params: CreateInventoryTransferDto,
		externalManager?: EntityManager,
	): Promise<{ movementGroupId: string; exitMovement: InventoryMovementOrmEntity; entryMovement: InventoryMovementOrmEntity }> {
		const run = async (manager: EntityManager) => {
			if (params.from_warehouse_id === params.to_warehouse_id) {
				throw new BadRequestException('La bodega de origen y de destino no pueden ser la misma.');
			}
			const movementGroupId = randomUUID();

			// 1. Obtener costo promedio de la bodega de origen
			const fromBalance = await manager.findOne(InventoryBalanceOrmEntity, {
				where: {
					company: { id: params.companyId },
					warehouse: { id: params.from_warehouse_id },
					product: { id: params.product_id },
				},
			});
			const costOrigin = fromBalance?.average_cost || 0;

			// 2. Salida de bodega origen
			const exitMovement = await this.registerExit(
				{
					companyId: params.companyId!,
					warehouseId: params.from_warehouse_id,
					productId: params.product_id,
					quantity: params.quantity,
					unitCost: costOrigin,
					movementReason: 'TRANSFER',
					collectionOriginName: 'TRANSFER_OUT',
					collectionOriginDocument: params.notes || 'Transferencia entre bodegas',
					movementGroupId,
					createdUserId: params.created_user_id,
				},
				manager,
			);

			// 3. Entrada en bodega destino conservando el costo de origen
			const entryMovement = await this.registerEntry(
				{
					companyId: params.companyId!,
					warehouseId: params.to_warehouse_id,
					productId: params.product_id,
					quantity: params.quantity,
					unitCost: costOrigin,
					movementReason: 'TRANSFER',
					collectionOriginName: 'TRANSFER_IN',
					collectionOriginDocument: params.notes || 'Transferencia entre bodegas',
					movementGroupId,
					createdUserId: params.created_user_id,
				},
				manager,
			);

			return { movementGroupId, exitMovement, entryMovement };
		};

		if (externalManager) {
			return await run(externalManager);
		}
		return await this.dataSource.transaction(run);
	}

	/**
	 * Ajuste físico de inventario (corrige el stock y registra entrada o salida según la diferencia)
	 */
	async createAdjustment(
		params: CreateInventoryAdjustmentDto,
		externalManager?: EntityManager,
	): Promise<{ balance: InventoryBalanceOrmEntity; movement?: InventoryMovementOrmEntity }> {
		const run = async (manager: EntityManager) => {
			// Bloqueo pesimista
			const balance = await manager
				.createQueryBuilder(InventoryBalanceOrmEntity, 'b')
				.setLock('pessimistic_write')
				.where('b.company_id = :companyId AND b.warehouse_id = :warehouseId AND b.product_id = :productId', {
					companyId: params.companyId,
					warehouseId: params.warehouse_id,
					productId: params.product_id,
				})
				.getOne();

			const currentStock = new Decimal(balance?.stock || 0);
			const targetStock = new Decimal(params.new_stock);
			if (targetStock.isNegative()) {
				throw new BadRequestException('El nuevo stock no puede ser negativo.');
			}
			const difference = targetStock.minus(currentStock);

			if (difference.isZero()) {
				return { balance: balance! };
			}

			let movement: InventoryMovementOrmEntity;
			if (difference.isPositive()) {
				movement = await this.registerEntry(
					{
						companyId: params.companyId!,
						warehouseId: params.warehouse_id,
						productId: params.product_id,
						quantity: difference.toNumber(),
						unitCost: params.unit_cost != null ? params.unit_cost : (balance?.average_cost || 0),
						movementReason: 'ADJUSTMENT',
						collectionOriginName: 'PHYSICAL_ADJUSTMENT',
						collectionOriginDocument: params.reason,
						createdUserId: params.created_user_id,
					},
					manager,
				);
			} else {
				movement = await this.registerExit(
					{
						companyId: params.companyId!,
						warehouseId: params.warehouse_id,
						productId: params.product_id,
						quantity: difference.abs().toNumber(),
						unitCost: balance?.average_cost || 0,
						movementReason: 'ADJUSTMENT',
						collectionOriginName: 'PHYSICAL_ADJUSTMENT',
						collectionOriginDocument: params.reason,
						createdUserId: params.created_user_id,
					},
					manager,
				);
			}

			const updatedBalance = await manager.findOne(InventoryBalanceOrmEntity, {
				where: {
					company: { id: params.companyId },
					warehouse: { id: params.warehouse_id },
					product: { id: params.product_id },
				},
			});

			return { balance: updatedBalance!, movement };
		};

		if (externalManager) {
			return await run(externalManager);
		}
		return await this.dataSource.transaction(run);
	}

	/**
	 * Anulación de un movimiento confirmado: genera el movimiento inverso atómicamente
	 */
	async reverseMovement(
		movementId: number,
		companyId: number,
		reason = 'REVERSAL',
		externalManager?: EntityManager,
	): Promise<InventoryMovementOrmEntity> {
		const run = async (manager: EntityManager) => {
			const orig = await manager.findOne(InventoryMovementOrmEntity, {
				where: { id: movementId, company: { id: companyId } },
				relations: ['product', 'warehouse'],
			});
			if (!orig) throw new NotFoundException('Movimiento original no encontrado.');

			const alreadyReversed = await manager.findOne(InventoryMovementOrmEntity, {
				where: { reversal_of_movement_id: movementId, company: { id: companyId } },
			});
			if (alreadyReversed) {
				throw new BadRequestException(`Este movimiento ya fue revertido en el movimiento #${alreadyReversed.id}.`);
			}

			const qty = Math.abs(Number(orig.quantity));
			if (orig.movement_type === 'IN') {
				return await this.registerExit(
					{
						companyId,
						warehouseId: orig.warehouse.id,
						productId: orig.product.id,
						quantity: qty,
						unitCost: Number(orig.unit_cost),
						movementReason: 'REVERSAL',
						collectionOriginName: 'REVERSAL_OF_IN',
						collectionOriginDocument: `Anulación mov #${orig.id}: ${orig.collection_origin_document || ''}`,
						reversalOfMovementId: orig.id,
					},
					manager,
				);
			} else {
				return await this.registerEntry(
					{
						companyId,
						warehouseId: orig.warehouse.id,
						productId: orig.product.id,
						quantity: qty,
						unitCost: Number(orig.unit_cost),
						movementReason: 'REVERSAL',
						collectionOriginName: 'REVERSAL_OF_OUT',
						collectionOriginDocument: `Anulación mov #${orig.id}: ${orig.collection_origin_document || ''}`,
						reversalOfMovementId: orig.id,
					},
					manager,
				);
			}
		};

		if (externalManager) {
			return await run(externalManager);
		}
		return await this.dataSource.transaction(run);
	}

	/**
	 * Consulta de existencias consolidadas de un producto por empresa y por bodega
	 */
	async getStock(companyId: number, productId: number) {
		const balances = await this.balanceRepo.find({
			where: { company: { id: companyId }, product: { id: productId } },
			relations: ['warehouse'],
		});

		let totalStock = new Decimal(0);
		let totalReserved = new Decimal(0);

		const warehouses = balances.map((b) => {
			const s = new Decimal(b.stock || 0);
			const r = new Decimal(b.reserved_stock || 0);
			totalStock = totalStock.plus(s);
			totalReserved = totalReserved.plus(r);
			return {
				warehouseId: b.warehouse.id,
				warehouseCode: b.warehouse.code,
				warehouseName: b.warehouse.name,
				isDefault: b.warehouse.is_default,
				stock: s.toNumber(),
				reservedStock: r.toNumber(),
				availableStock: s.minus(r).toNumber(),
				averageCost: Number(b.average_cost || 0),
			};
		});

		return {
			productId,
			totalStock: totalStock.toNumber(),
			totalReserved: totalReserved.toNumber(),
			availableStock: totalStock.minus(totalReserved).toNumber(),
			warehouses,
		};
	}

	/**
	 * Consulta de existencias por bodega específica
	 */
	async getStockByWarehouse(companyId: number, warehouseId: number, productId?: number) {
		const qb = this.balanceRepo
			.createQueryBuilder('b')
			.innerJoinAndSelect('b.warehouse', 'w')
			.innerJoinAndSelect('b.product', 'p')
			.where('b.company_id = :companyId AND b.warehouse_id = :warehouseId', { companyId, warehouseId });

		if (productId) {
			qb.andWhere('b.product_id = :productId', { productId });
		}

		const rows = await qb.getMany();
		return rows.map((b) => {
			const s = Number(b.stock || 0);
			const r = Number(b.reserved_stock || 0);
			return {
				id: b.id,
				productId: b.product.id,
				productCode: b.product.code,
				productName: b.product.name,
				itemType: b.product.item_type,
				warehouseId: b.warehouse.id,
				warehouseName: b.warehouse.name,
				stock: s,
				reservedStock: r,
				availableStock: Math.max(0, s - r),
				averageCost: Number(b.average_cost || 0),
				updated_at: b.updated_at,
			};
		});
	}

	/**
	 * Consulta del Kardex histórico inmutable
	 */
	async getKardex(companyId: number, productId?: number, warehouseId?: number, fromDate?: string, toDate?: string) {
		const qb = this.movementRepo
			.createQueryBuilder('m')
			.innerJoinAndSelect('m.warehouse', 'w')
			.innerJoinAndSelect('m.product', 'p')
			.where('m.company_id = :companyId', { companyId })
			.orderBy('m.movement_at', 'DESC')
			.addOrderBy('m.id', 'DESC');

		if (productId) {
			qb.andWhere('m.product_id = :productId', { productId });
		}

		if (warehouseId) {
			qb.andWhere('m.warehouse_id = :warehouseId', { warehouseId });
		}
		if (fromDate) {
			qb.andWhere('m.movement_at >= :fromDate', { fromDate });
		}
		if (toDate) {
			qb.andWhere('m.movement_at <= :toDate', { toDate });
		}

		const rows = await qb.getMany();
		return rows.map((m) => ({
			id: m.id,
			date: m.movement_at,
			warehouseId: m.warehouse.id,
			warehouseName: m.warehouse.name,
			productId: m.product.id,
			productCode: m.product_code,
			productName: m.product_name,
			type: m.movement_type,
			reason: m.movement_reason,
			quantity: Number(m.quantity),
			unitCost: Number(m.unit_cost),
			totalCost: Number(m.total_cost),
			stockAfter: Number(m.stock_after),
			originDocument: m.collection_origin_document,
			originName: m.collection_origin_name,
			groupId: m.movement_group_id,
			reversalOfId: m.reversal_of_movement_id,
		}));
	}

	/**
	 * Conciliación de inventario: compara suma histórica de movimientos con saldos actuales
	 */
	async reconcileStock(companyId: number, warehouseId: number, productId: number) {
		const sumResult = await this.movementRepo
			.createQueryBuilder('m')
			.select('COALESCE(SUM(m.quantity), 0)', 'total')
			.where('m.company_id = :companyId AND m.warehouse_id = :warehouseId AND m.product_id = :productId', {
				companyId,
				warehouseId,
				productId,
			})
			.getRawOne();

		const historicalStock = Number(sumResult?.total || 0);

		const balance = await this.balanceRepo.findOne({
			where: { company: { id: companyId }, warehouse: { id: warehouseId }, product: { id: productId } },
		});

		const currentBalanceStock = Number(balance?.stock || 0);
		const difference = Number((currentBalanceStock - historicalStock).toFixed(6));

		return {
			companyId,
			warehouseId,
			productId,
			currentBalanceStock,
			historicalStock,
			difference,
			isBalanced: Math.abs(difference) < 0.000001,
		};
	}

	// =========================================================================
	// 7. CRUD DEL CATÁLOGO ÚNICO CENTRAL (tab_items: PRODUCT, SERVICE, LABOR)
	// =========================================================================
	async listUnifiedItems(
		companyId: number,
		filters?: { type?: string; categoryId?: number; search?: string; status?: boolean },
	) {
		const qb = this.unifiedItemRepo
			.createQueryBuilder('i')
			.leftJoinAndSelect('i.category', 'c')
			.leftJoinAndSelect('i.vat_tax', 'vat_tax')
			.leftJoinAndSelect('i.extra_tax_links', 'extra_tax_links')
			.leftJoinAndSelect('extra_tax_links.tax', 'extra_tax')
			.where('i.company_id = :companyId AND i.deleted = false', { companyId })
			.orderBy('i.id', 'DESC');

		if (filters?.type && filters.type.trim()) {
			qb.andWhere('i.item_type = :type', { type: filters.type.trim().toUpperCase() });
		}
		if (filters?.categoryId) {
			qb.andWhere('i.product_category_id = :catId', { catId: filters.categoryId });
		}
		if (filters?.status !== undefined) {
			qb.andWhere('i.ind_active = :status', { status: filters.status });
		}
		if (filters?.search && filters.search.trim()) {
			const q = `%${filters.search.trim().toLowerCase()}%`;
			qb.andWhere('(LOWER(i.code) LIKE :q OR LOWER(i.name) LIKE :q OR LOWER(i.sku) LIKE :q)', { q });
		}

		const items = await qb.getMany();

		// Cargar saldos consolidados para productos tipo PRODUCT
		const productIds = items.filter((i) => i.item_type === 'PRODUCT').map((i) => i.id);
		let balancesMap: Record<number, { totalStock: number; totalReserved: number }> = {};

		if (productIds.length > 0) {
			const balances = await this.balanceRepo
				.createQueryBuilder('b')
				.select('b.product_id', 'productId')
				.addSelect('COALESCE(SUM(b.stock), 0)', 'totalStock')
				.addSelect('COALESCE(SUM(b.reserved_stock), 0)', 'totalReserved')
				.where('b.company_id = :companyId AND b.product_id IN (:...productIds)', { companyId, productIds })
				.groupBy('b.product_id')
				.getRawMany();

			balances.forEach((row) => {
				balancesMap[Number(row.productId)] = {
					totalStock: Number(row.totalStock),
					totalReserved: Number(row.totalReserved),
				};
			});
		}

		return items.map((i) => {
			const bal = balancesMap[i.id] || { totalStock: 0, totalReserved: 0 };
			const { extraTaxes, extraTaxIds } = this.extractExtraTaxes(i.extra_tax_links);
			return {
				id: i.id,
				companyId,
				code: i.code,
				sku: i.sku || '',
				name: i.name,
				description: i.description || '',
				itemType: i.item_type,
				item_type: i.item_type,
				categoryId: i.product_category_id,
				product_category_id: i.product_category_id,
				categoryName: i.category?.name || i.category_name || 'Sin categoría',
				category: i.category?.name || i.category_name || 'Sin categoría',
				unitMeasure: i.unit_measure,
				unit_measure: i.unit_measure,
				unit: i.unit_measure,
				salePrice: Number(i.sale_price),
				sale_price: Number(i.sale_price),
				purchasePrice: Number(i.purchase_price),
				purchase_price: Number(i.purchase_price),
				vat_tax_id: i.vat_tax_id ?? null,
				vatTaxId: i.vat_tax_id ?? null,
				vat_tax: this.serializeTaxSummary(i.vat_tax),
				extra_tax_ids: extraTaxIds,
				extraTaxIds: extraTaxIds,
				extra_taxes: extraTaxes,
				tax_units_per_unit: Number(i.tax_units_per_unit || 1),
				taxUnitsPerUnit: Number(i.tax_units_per_unit || 1),
				taxRate: i.vat_tax ? Number(i.vat_tax.percentage) : null,
				tax_rate: i.vat_tax ? Number(i.vat_tax.percentage) : null,
				stockCurrent: bal.totalStock,
				stock_current: bal.totalStock,
				reservedStock: bal.totalReserved,
				availableStock: Math.max(0, bal.totalStock - bal.totalReserved),
				indActive: i.ind_active,
				status: i.ind_active,
				enabled: i.ind_active,
				created_at: i.created_at,
			};
		});
	}

	async getUnifiedItemById(id: number, companyId: number) {
		const item = await this.unifiedItemRepo.findOne({
			where: { id, company: { id: companyId }, deleted: false },
			relations: ['category', 'vat_tax', 'extra_tax_links', 'extra_tax_links.tax'],
		});
		if (!item) throw new NotFoundException('Concepto no encontrado.');

		let stockInfo: any = { totalStock: 0, totalReserved: 0, availableStock: 0, warehouses: [] };
		if (item.item_type === 'PRODUCT') {
			stockInfo = await this.getStock(companyId, id);
		}
		const { extraTaxes, extraTaxIds } = this.extractExtraTaxes(item.extra_tax_links);

		return {
			id: item.id,
			companyId,
			code: item.code,
			sku: item.sku || '',
			name: item.name,
			description: item.description || '',
			itemType: item.item_type,
			item_type: item.item_type,
			categoryId: item.product_category_id,
			product_category_id: item.product_category_id,
			categoryName: item.category?.name || item.category_name || '',
			unitMeasure: item.unit_measure,
			salePrice: Number(item.sale_price),
			purchasePrice: Number(item.purchase_price),
			vat_tax_id: item.vat_tax_id ?? null,
			vatTaxId: item.vat_tax_id ?? null,
			vat_tax: this.serializeTaxSummary(item.vat_tax),
			extra_tax_ids: extraTaxIds,
			extraTaxIds: extraTaxIds,
			extra_taxes: extraTaxes,
			tax_units_per_unit: Number(item.tax_units_per_unit || 1),
			taxUnitsPerUnit: Number(item.tax_units_per_unit || 1),
			taxRate: item.vat_tax ? Number(item.vat_tax.percentage) : null,
			indActive: item.ind_active,
			status: item.ind_active,
			stockInfo,
			created_at: item.created_at,
		};
	}

	async createUnifiedItem(dto: CreateUnifiedItemDto, userId?: number) {
		return await this.dataSource.transaction(async (manager) => {
			const companyId = dto.companyId || 1;
			const itemType = (dto.item_type || 'PRODUCT').trim().toUpperCase();

			// 1. Prefijo de código según tipo
			let prefix = 'ART-';
			if (itemType === 'SERVICE') prefix = 'SRV-';
			if (itemType === 'LABOR') prefix = 'MO-';

			const code = dto.code?.trim() || (await this.generateNextCode(this.unifiedItemRepo, companyId, prefix));

			// 2. Resolver categoría y validar obligatoriedad
			const catId = dto.product_category_id ?? dto.productCategoryId;
			let categoryEntity: InventoryCategoryOrmEntity | null = null;
			let categoryName = dto.category_name || '';

			if (catId) {
				categoryEntity = await manager.findOne(InventoryCategoryOrmEntity, {
					where: { id: catId, company: { id: companyId }, deleted: false },
				});
				if (categoryEntity) {
					categoryName = categoryEntity.name;
				}
			}

			const resolvedTaxes = await this.resolveInventoryTaxes(
				dto.vat_tax_id,
				dto.extra_tax_ids,
			);

			const entity = manager.create(ItemOrmEntity, {
				company: { id: companyId } as any,
				code,
				sku: dto.sku || '',
				name: dto.name.trim(),
				description: dto.description || '',
				item_type: itemType,
				category: categoryEntity || undefined,
				product_category_id: categoryEntity?.id || undefined,
				category_name: categoryName,
				unit_measure: dto.unit_measure || (itemType === 'SERVICE' ? 'SERV' : itemType === 'LABOR' ? 'HORA' : 'UND'),
				sale_price: Number(dto.sale_price || 0),
				purchase_price: Number(dto.purchase_price || 0),
				vat_tax_id: resolvedTaxes.vat_tax_id,
				tax_units_per_unit: Number(dto.tax_units_per_unit ?? 1),
				ind_active: dto.ind_active !== false,
				deleted: false,
			});

			const saved = await manager.save(ItemOrmEntity, entity);
			await this.syncExtraTaxLinks(
				manager,
				ItemTaxOrmEntity,
				'item_id',
				saved.id,
				resolvedTaxes.extra_tax_ids,
			);

			// 3. Si es un PRODUCT y se indicó stock inicial y bodega, registrar la apertura
			const initialStock = Number(dto.initial_stock || 0);
			const warehouseId = dto.warehouse_id;

			if (itemType === 'PRODUCT' && initialStock > 0 && warehouseId) {
				await this.registerEntry(
					{
						companyId,
						warehouseId,
						productId: saved.id,
						quantity: initialStock,
						unitCost: Number(dto.purchase_price || 0),
						movementReason: 'OPENING',
						collectionOriginName: 'INITIAL_STOCK',
						collectionOriginDocument: `Apertura inicial ítem ${saved.code}`,
						createdUserId: userId,
					},
					manager,
				);
			}

			return saved;
		});
	}

	async updateUnifiedItem(id: number, companyId: number, dto: UpdateUnifiedItemDto) {
		return await this.dataSource.transaction(async (manager) => {
			const existing = await manager.findOne(ItemOrmEntity, {
				where: { id, company: { id: companyId }, deleted: false },
				relations: ['category'],
			});
			if (!existing) throw new NotFoundException('Concepto no encontrado.');

			if (dto.code) existing.code = dto.code.trim();
			if (dto.sku !== undefined) existing.sku = dto.sku;
			if (dto.name) existing.name = dto.name.trim();
			if (dto.description !== undefined) existing.description = dto.description;
			if (dto.item_type) existing.item_type = dto.item_type.trim().toUpperCase();

			const catId = dto.product_category_id ?? dto.productCategoryId;
			if (catId !== undefined) {
				if (catId) {
					const cat = await manager.findOne(InventoryCategoryOrmEntity, {
						where: { id: catId, company: { id: companyId }, deleted: false },
					});
					if (cat) {
						existing.category = cat;
						existing.product_category_id = cat.id;
						existing.category_name = cat.name;
					}
				} else {
					existing.category = null as any;
					existing.product_category_id = null as any;
					existing.category_name = '';
				}
			}

			if (dto.unit_measure) existing.unit_measure = dto.unit_measure;
			if (dto.sale_price !== undefined) existing.sale_price = Number(dto.sale_price);
			if (dto.purchase_price !== undefined) existing.purchase_price = Number(dto.purchase_price);
			if (dto.vat_tax_id !== undefined || dto.extra_tax_ids !== undefined) {
				const existingLinks = await manager.find(ItemTaxOrmEntity, {
					where: { item_id: existing.id, item: { company: { id: companyId } } },
				});
				const resolvedTaxes = await this.resolveInventoryTaxes(
					dto.vat_tax_id !== undefined ? dto.vat_tax_id : existing.vat_tax_id,
					dto.extra_tax_ids !== undefined
						? dto.extra_tax_ids
						: existingLinks.map((l) => l.tax_id),
				);
				existing.vat_tax_id = resolvedTaxes.vat_tax_id;
				await this.syncExtraTaxLinks(
					manager,
					ItemTaxOrmEntity,
					'item_id',
					existing.id,
					resolvedTaxes.extra_tax_ids,
				);
			}
			if (dto.ind_active !== undefined) existing.ind_active = dto.ind_active;

			return await manager.save(ItemOrmEntity, existing);
		});
	}

	async deleteUnifiedItem(id: number, companyId: number) {
		const item = await this.unifiedItemRepo.findOne({
			where: { id, company: { id: companyId }, deleted: false },
		});
		if (!item) throw new NotFoundException('Concepto no encontrado.');

		// Regla 10: Los artículos utilizados en documentos confirmados no deben eliminarse físicamente; deben desactivarse.
		const movementsCount = await this.movementRepo.count({
			where: { product: { id }, company: { id: companyId } },
		});

		if (movementsCount > 0) {
			item.ind_active = false;
			await this.unifiedItemRepo.save(item);
			return { deleted: false, deactivated: true, message: 'El artículo tiene movimientos históricos registrados; se ha desactivado.' };
		}

		item.deleted = true;
		item.ind_active = false;
		await this.unifiedItemRepo.save(item);
		return { deleted: true, id };
	}
}
