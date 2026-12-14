import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { TaxOrmEntity } from '../infrastructure/persistence/tax.orm-entity';
import { CreateTaxDto, UpdateTaxDto } from './dto/tax.dto';

export interface SriDefaultTaxSeed {
	code: string;
	type: string;
	sri_tax_code: string;
	sri_percentage_code: string;
	description: string;
	percentage: number;
	calculation_method: 'PERCENTAGE' | 'SPECIFIC_PER_UNIT';
	unit_amount: number;
	applies_to_vat_base: boolean;
	receives_prior_tax_base: boolean;
	calculation_order: number;
	is_default: boolean;
}

export const DEFAULT_SRI_TAX_SEEDS: SriDefaultTaxSeed[] = [
	// IVA (Tabla 16 = '2', Tabla 17 SRI)
	{ code: 'IVA-15', type: 'IVA', sri_tax_code: '2', sri_percentage_code: '4', description: 'IVA 15%', percentage: 15, calculation_method: 'PERCENTAGE', unit_amount: 0, applies_to_vat_base: false, receives_prior_tax_base: true, calculation_order: 20, is_default: true },
	{ code: 'IVA-0', type: 'IVA', sri_tax_code: '2', sri_percentage_code: '0', description: 'IVA 0%', percentage: 0, calculation_method: 'PERCENTAGE', unit_amount: 0, applies_to_vat_base: false, receives_prior_tax_base: true, calculation_order: 20, is_default: false },
	{ code: 'IVA-5', type: 'IVA', sri_tax_code: '2', sri_percentage_code: '5', description: 'IVA 5%', percentage: 5, calculation_method: 'PERCENTAGE', unit_amount: 0, applies_to_vat_base: false, receives_prior_tax_base: true, calculation_order: 20, is_default: false },
	{ code: 'IVA-8', type: 'IVA', sri_tax_code: '2', sri_percentage_code: '8', description: 'IVA 8%', percentage: 8, calculation_method: 'PERCENTAGE', unit_amount: 0, applies_to_vat_base: false, receives_prior_tax_base: true, calculation_order: 20, is_default: false },
	{ code: 'IVA-12', type: 'IVA', sri_tax_code: '2', sri_percentage_code: '2', description: 'IVA 12%', percentage: 12, calculation_method: 'PERCENTAGE', unit_amount: 0, applies_to_vat_base: false, receives_prior_tax_base: true, calculation_order: 20, is_default: false },
	{ code: 'IVA-13', type: 'IVA', sri_tax_code: '2', sri_percentage_code: '10', description: 'IVA 13%', percentage: 13, calculation_method: 'PERCENTAGE', unit_amount: 0, applies_to_vat_base: false, receives_prior_tax_base: true, calculation_order: 20, is_default: false },
	{ code: 'IVA-14', type: 'IVA', sri_tax_code: '2', sri_percentage_code: '3', description: 'IVA 14%', percentage: 14, calculation_method: 'PERCENTAGE', unit_amount: 0, applies_to_vat_base: false, receives_prior_tax_base: true, calculation_order: 20, is_default: false },
	{ code: 'IVA-NO-OBJ', type: 'IVA', sri_tax_code: '2', sri_percentage_code: '6', description: 'No Objeto de IVA', percentage: 0, calculation_method: 'PERCENTAGE', unit_amount: 0, applies_to_vat_base: false, receives_prior_tax_base: true, calculation_order: 20, is_default: false },
	{ code: 'IVA-EXENTO', type: 'IVA', sri_tax_code: '2', sri_percentage_code: '7', description: 'Exento de IVA', percentage: 0, calculation_method: 'PERCENTAGE', unit_amount: 0, applies_to_vat_base: false, receives_prior_tax_base: true, calculation_order: 20, is_default: false },

	// ICE (Tabla 16 = '3', Tabla 18 SRI — tarifas editables por empresa)
	{ code: 'ICE-3011', type: 'ICE', sri_tax_code: '3', sri_percentage_code: '3011', description: 'ICE Cigarrillos Rubios', percentage: 0, calculation_method: 'SPECIFIC_PER_UNIT', unit_amount: 0.16, applies_to_vat_base: true, receives_prior_tax_base: false, calculation_order: 10, is_default: false },
	{ code: 'ICE-3021', type: 'ICE', sri_tax_code: '3', sri_percentage_code: '3021', description: 'ICE Cigarrillos Negros', percentage: 0, calculation_method: 'SPECIFIC_PER_UNIT', unit_amount: 0.16, applies_to_vat_base: true, receives_prior_tax_base: false, calculation_order: 10, is_default: false },
	{ code: 'ICE-3031', type: 'ICE', sri_tax_code: '3', sri_percentage_code: '3031', description: 'ICE Bebidas Alcohólicas', percentage: 75, calculation_method: 'PERCENTAGE', unit_amount: 0, applies_to_vat_base: true, receives_prior_tax_base: false, calculation_order: 10, is_default: false },
	{ code: 'ICE-3041', type: 'ICE', sri_tax_code: '3', sri_percentage_code: '3041', description: 'ICE Cerveza Industrial', percentage: 75, calculation_method: 'PERCENTAGE', unit_amount: 0, applies_to_vat_base: true, receives_prior_tax_base: false, calculation_order: 10, is_default: false },
	{ code: 'ICE-3051', type: 'ICE', sri_tax_code: '3', sri_percentage_code: '3051', description: 'ICE Bebidas Azucaradas', percentage: 10, calculation_method: 'PERCENTAGE', unit_amount: 0, applies_to_vat_base: true, receives_prior_tax_base: false, calculation_order: 10, is_default: false },
	{ code: 'ICE-3092', type: 'ICE', sri_tax_code: '3', sri_percentage_code: '3092', description: 'ICE TV Pagada', percentage: 15, calculation_method: 'PERCENTAGE', unit_amount: 0, applies_to_vat_base: true, receives_prior_tax_base: false, calculation_order: 10, is_default: false },
	{ code: 'ICE-3093', type: 'ICE', sri_tax_code: '3', sri_percentage_code: '3093', description: 'ICE Telefonía', percentage: 15, calculation_method: 'PERCENTAGE', unit_amount: 0, applies_to_vat_base: true, receives_prior_tax_base: false, calculation_order: 10, is_default: false },
	{ code: 'ICE-3610', type: 'ICE', sri_tax_code: '3', sri_percentage_code: '3610', description: 'ICE Perfumes', percentage: 20, calculation_method: 'PERCENTAGE', unit_amount: 0, applies_to_vat_base: true, receives_prior_tax_base: false, calculation_order: 10, is_default: false },
	{ code: 'ICE-3680', type: 'ICE', sri_tax_code: '3', sri_percentage_code: '3680', description: 'ICE Fundas Plásticas', percentage: 0, calculation_method: 'SPECIFIC_PER_UNIT', unit_amount: 0.08, applies_to_vat_base: true, receives_prior_tax_base: false, calculation_order: 10, is_default: false },

	// IRBPNR (Tabla 16 = '5', código '5001')
	{ code: 'IRBPNR-5001', type: 'IRBPNR', sri_tax_code: '5', sri_percentage_code: '5001', description: 'IRBPNR', percentage: 0, calculation_method: 'SPECIFIC_PER_UNIT', unit_amount: 0.02, applies_to_vat_base: false, receives_prior_tax_base: false, calculation_order: 30, is_default: false },
];

@Injectable()
export class TaxService {
	constructor(
		@InjectRepository(TaxOrmEntity)
		private readonly taxRepo: Repository<TaxOrmEntity>,
	) {}

	/**
	 * Siembra los impuestos oficiales del SRI en la empresa cuando aún no tiene registros en `tab_taxes`.
	 */
	async ensureDefaultTaxes(companyId: number): Promise<void> {
		const count = await this.taxRepo.count({
			where: { company_id: companyId, deleted: false },
		});
		if (count > 0) return;

		for (const d of DEFAULT_SRI_TAX_SEEDS) {
			const tax = this.taxRepo.create({
				company_id: companyId,
				code: d.code,
				type: d.type,
				sri_tax_code: d.sri_tax_code,
				sri_percentage_code: d.sri_percentage_code,
				description: d.description,
				percentage: d.percentage,
				calculation_method: d.calculation_method,
				unit_amount: d.unit_amount,
				applies_to_vat_base: d.applies_to_vat_base,
				receives_prior_tax_base: d.receives_prior_tax_base,
				calculation_order: d.calculation_order,
				is_default: d.is_default,
				status: 'ACTIVO',
				deleted: false,
			});
			await this.taxRepo.save(tax);
		}
	}

	async list(companyId: number, onlyActive = false): Promise<TaxOrmEntity[]> {
		await this.ensureDefaultTaxes(companyId);

		const where: any = { company_id: companyId, deleted: false };
		if (onlyActive) {
			where.status = 'ACTIVO';
		}

		return this.taxRepo.find({
			where,
			order: { calculation_order: 'ASC', is_default: 'DESC', percentage: 'DESC', id: 'ASC' },
		});
	}

	async findEnabledForCompanyByIds(ids: number[], companyId: number): Promise<TaxOrmEntity[]> {
		if (!ids.length) return [];
		return this.taxRepo.find({
			where: { id: In(ids), company_id: companyId, status: 'ACTIVO', deleted: false },
		});
	}

	async getDefaultVatRate(companyId?: number): Promise<number> {
		const whereBase: any = { status: 'ACTIVO', deleted: false };
		if (companyId) whereBase.company_id = companyId;

		const def = await this.taxRepo.findOne({
			where: { ...whereBase, is_default: true },
			order: { id: 'ASC' },
		});
		if (def) return Number(def.percentage || 0);

		const fallback = await this.taxRepo.findOne({
			where: { ...whereBase, type: 'IVA' },
			order: { percentage: 'DESC', id: 'ASC' },
		});
		return fallback ? Number(fallback.percentage || 0) : 0;
	}

	async get(id: number, companyId: number): Promise<TaxOrmEntity> {
		const tax = await this.taxRepo.findOne({
			where: { id, company_id: companyId, deleted: false },
		});
		if (!tax) {
			throw new NotFoundException(`El impuesto con ID ${id} no existe en la empresa.`);
		}
		return tax;
	}

	async create(companyId: number, dto: CreateTaxDto, userId?: number): Promise<TaxOrmEntity> {
		const code = dto.code.trim();
		const type = dto.type.trim().toUpperCase();
		const sriPctCode = dto.sri_percentage_code.trim();

		const existingCode = await this.taxRepo.findOne({
			where: { company_id: companyId, code, deleted: false },
		});
		if (existingCode) {
			throw new ConflictException(`Ya existe un impuesto con el código "${code}" en esta empresa.`);
		}

		const existingSri = await this.taxRepo.findOne({
			where: { company_id: companyId, type, sri_percentage_code: sriPctCode, deleted: false },
		});
		if (existingSri) {
			throw new ConflictException(`Ya existe un impuesto ${type} con código SRI "${sriPctCode}" en esta empresa.`);
		}

		if (dto.is_default) {
			await this.taxRepo.update({ company_id: companyId, deleted: false }, { is_default: false });
		}

		const entity = this.taxRepo.create({
			company_id: companyId,
			code,
			type,
			sri_tax_code: dto.sri_tax_code.trim(),
			sri_percentage_code: sriPctCode,
			description: dto.description.trim(),
			percentage: Number(dto.percentage ?? 0),
			calculation_method: dto.calculation_method || 'PERCENTAGE',
			unit_amount: Number(dto.unit_amount ?? 0),
			applies_to_vat_base: Boolean(dto.applies_to_vat_base ?? false),
			receives_prior_tax_base: Boolean(dto.receives_prior_tax_base ?? false),
			calculation_order: Number(dto.calculation_order ?? 20),
			status: dto.status || 'ACTIVO',
			is_default: Boolean(dto.is_default),
			deleted: false,
			created_by: userId ?? null,
		});

		return this.taxRepo.save(entity);
	}

	async update(id: number, companyId: number, dto: UpdateTaxDto, userId?: number): Promise<TaxOrmEntity> {
		const tax = await this.get(id, companyId);

		const nextCode = dto.code !== undefined ? dto.code.trim() : tax.code;
		const nextType = dto.type !== undefined ? dto.type.trim().toUpperCase() : tax.type;
		const nextSriPct = dto.sri_percentage_code !== undefined ? dto.sri_percentage_code.trim() : tax.sri_percentage_code;

		if (nextCode !== tax.code) {
			const dupCode = await this.taxRepo.findOne({ where: { company_id: companyId, code: nextCode, deleted: false } });
			if (dupCode && dupCode.id !== id) {
				throw new ConflictException(`Ya existe otro impuesto con código "${nextCode}" en esta empresa.`);
			}
		}
		if (nextType !== tax.type || nextSriPct !== tax.sri_percentage_code) {
			const dupSri = await this.taxRepo.findOne({
				where: { company_id: companyId, type: nextType, sri_percentage_code: nextSriPct, deleted: false },
			});
			if (dupSri && dupSri.id !== id) {
				throw new ConflictException(`Ya existe otro impuesto ${nextType} con código SRI "${nextSriPct}" en esta empresa.`);
			}
		}

		if (dto.is_default) {
			await this.taxRepo.update({ company_id: companyId, deleted: false }, { is_default: false });
		}

		tax.code = nextCode;
		tax.type = nextType;
		tax.sri_percentage_code = nextSriPct;
		if (dto.sri_tax_code !== undefined) tax.sri_tax_code = dto.sri_tax_code.trim();
		if (dto.description !== undefined) tax.description = dto.description.trim();
		if (dto.percentage !== undefined) tax.percentage = Number(dto.percentage);
		if (dto.calculation_method !== undefined) tax.calculation_method = dto.calculation_method;
		if (dto.unit_amount !== undefined) tax.unit_amount = Number(dto.unit_amount);
		if (dto.applies_to_vat_base !== undefined) tax.applies_to_vat_base = Boolean(dto.applies_to_vat_base);
		if (dto.receives_prior_tax_base !== undefined) tax.receives_prior_tax_base = Boolean(dto.receives_prior_tax_base);
		if (dto.calculation_order !== undefined) tax.calculation_order = Number(dto.calculation_order);
		if (dto.status !== undefined) tax.status = dto.status;
		if (dto.is_default !== undefined) tax.is_default = Boolean(dto.is_default);
		if (userId) tax.updated_by = userId;

		return this.taxRepo.save(tax);
	}

	async toggleStatus(id: number, companyId: number, userId?: number): Promise<TaxOrmEntity> {
		const tax = await this.get(id, companyId);
		tax.status = tax.status === 'ACTIVO' ? 'INACTIVO' : 'ACTIVO';
		if (userId) tax.updated_by = userId;
		return this.taxRepo.save(tax);
	}

	async remove(id: number, companyId: number, userId?: number): Promise<{ success: true; message: string }> {
		const tax = await this.get(id, companyId);
		tax.deleted = true;
		tax.status = 'INACTIVO';
		if (userId) tax.updated_by = userId;
		await this.taxRepo.save(tax);
		return { success: true, message: 'Impuesto eliminado correctamente.' };
	}

	/**
	 * Copia un impuesto existente en todas las empresas activas que aún no lo tengan
	 * (solo administrador), para no repetirlo empresa por empresa.
	 */
	async replicateToAllCompanies(id: number, sourceCompanyId: number, userId?: number) {
		const source = await this.get(id, sourceCompanyId);
		const companies: Array<{ id: number }> = await this.taxRepo.query(
			`SELECT id FROM tab_company WHERE deleted = false ORDER BY id ASC`,
		);

		let createdCount = 0;
		let skippedCount = 0;

		for (const comp of companies) {
			const targetCompanyId = Number(comp.id);
			const exists = await this.taxRepo.findOne({
				where: [
					{ company_id: targetCompanyId, code: source.code, deleted: false },
					{
						company_id: targetCompanyId,
						type: source.type,
						sri_percentage_code: source.sri_percentage_code,
						deleted: false,
					},
				],
			});
			if (exists) {
				skippedCount++;
				continue;
			}

			await this.taxRepo.save(
				this.taxRepo.create({
					company_id: targetCompanyId,
					code: source.code,
					type: source.type,
					sri_tax_code: source.sri_tax_code,
					sri_percentage_code: source.sri_percentage_code,
					description: source.description,
					percentage: Number(source.percentage),
					calculation_method: source.calculation_method,
					unit_amount: Number(source.unit_amount),
					applies_to_vat_base: Boolean(source.applies_to_vat_base),
					receives_prior_tax_base: Boolean(source.receives_prior_tax_base),
					calculation_order: Number(source.calculation_order),
					status: source.status,
					is_default: false,
					deleted: false,
					created_by: userId ?? null,
				}),
			);
			createdCount++;
		}

		return {
			success: true,
			createdCount,
			skippedCount,
			message: `Impuesto replicado a ${createdCount} empresa(s); ${skippedCount} ya lo tenían.`,
		};
	}
}
