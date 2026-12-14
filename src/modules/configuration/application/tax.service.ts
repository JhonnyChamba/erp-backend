import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { TaxOrmEntity } from '../infrastructure/persistence/tax.orm-entity';
import { CreateTaxDto, UpdateTaxDto } from './dto/tax.dto';

@Injectable()
export class TaxService {
	constructor(
		@InjectRepository(TaxOrmEntity)
		private readonly taxRepo: Repository<TaxOrmEntity>,
	) {}

	async list(onlyActive = false): Promise<TaxOrmEntity[]> {
		const where: any = { deleted: false };
		if (onlyActive) {
			where.status = 'ACTIVO';
		}

		return this.taxRepo.find({
			where,
			order: { calculation_order: 'ASC', is_default: 'DESC', percentage: 'DESC', id: 'ASC' },
		});
	}

	async findEnabledByIds(ids: number[]): Promise<TaxOrmEntity[]> {
		if (!ids.length) return [];
		return this.taxRepo.find({
			where: { id: In(ids), status: 'ACTIVO', deleted: false },
		});
	}

	async getDefaultVatRate(): Promise<number> {
		const def = await this.taxRepo.findOne({
			where: { sri_tax_code: '2', is_default: true, status: 'ACTIVO', deleted: false },
			order: { id: 'ASC' },
		});
		if (def) return Number(def.percentage || 0);

		const fallback = await this.taxRepo.findOne({
			where: { sri_tax_code: '2', status: 'ACTIVO', deleted: false },
			order: { percentage: 'DESC', id: 'ASC' },
		});
		return fallback ? Number(fallback.percentage || 0) : 0;
	}

	async get(id: number): Promise<TaxOrmEntity> {
		const tax = await this.taxRepo.findOne({
			where: { id, deleted: false },
		});
		if (!tax) {
			throw new NotFoundException(`El impuesto con ID ${id} no existe.`);
		}
		return tax;
	}

	async create(dto: CreateTaxDto, userId?: number): Promise<TaxOrmEntity> {
		const code = dto.code.trim();
		const type = dto.type.trim().toUpperCase();
		const sriPctCode = dto.sri_percentage_code.trim();

		const existingCode = await this.taxRepo.findOne({
			where: { code, deleted: false },
		});
		if (existingCode) {
			throw new ConflictException(`Ya existe un impuesto con el código "${code}".`);
		}

		const existingSri = await this.taxRepo.findOne({
			where: { type, sri_percentage_code: sriPctCode, deleted: false },
		});
		if (existingSri) {
			throw new ConflictException(`Ya existe un impuesto ${type} con código SRI "${sriPctCode}".`);
		}

		const sriTaxCode = dto.sri_tax_code.trim();
		if (dto.is_default) {
			await this.taxRepo.update({ sri_tax_code: sriTaxCode, deleted: false }, { is_default: false });
		}

		const entity = this.taxRepo.create({
			code,
			type,
			sri_tax_code: sriTaxCode,
			sri_percentage_code: sriPctCode,
			description: dto.description.trim(),
			percentage: Number(dto.percentage ?? 0),
			calculation_method: dto.calculation_method || 'PERCENTAGE',
			unit_amount: Number(dto.unit_amount ?? 0),
			base_type: dto.base_type || 'MONETARY',
			applies_to_vat_base: Boolean(dto.applies_to_vat_base ?? false),
			receives_prior_tax_base: Boolean(dto.receives_prior_tax_base ?? false),
			calculation_order: Number(dto.calculation_order ?? 20),
			verified: dto.verified ?? true,
			status: dto.status || 'ACTIVO',
			is_default: Boolean(dto.is_default),
			deleted: false,
			created_by: userId ?? null,
		});

		return this.taxRepo.save(entity);
	}

	async update(id: number, dto: UpdateTaxDto, userId?: number): Promise<TaxOrmEntity> {
		const tax = await this.get(id);

		const nextCode = dto.code !== undefined ? dto.code.trim() : tax.code;
		const nextType = dto.type !== undefined ? dto.type.trim().toUpperCase() : tax.type;
		const nextSriPct = dto.sri_percentage_code !== undefined ? dto.sri_percentage_code.trim() : tax.sri_percentage_code;

		if (nextCode !== tax.code) {
			const dupCode = await this.taxRepo.findOne({ where: { code: nextCode, deleted: false } });
			if (dupCode && dupCode.id !== id) {
				throw new ConflictException(`Ya existe otro impuesto con código "${nextCode}".`);
			}
		}
		if (nextType !== tax.type || nextSriPct !== tax.sri_percentage_code) {
			const dupSri = await this.taxRepo.findOne({
				where: { type: nextType, sri_percentage_code: nextSriPct, deleted: false },
			});
			if (dupSri && dupSri.id !== id) {
				throw new ConflictException(`Ya existe otro impuesto ${nextType} con código SRI "${nextSriPct}".`);
			}
		}

		const targetSriTaxCode = dto.sri_tax_code !== undefined ? dto.sri_tax_code.trim() : tax.sri_tax_code;
		if (dto.is_default) {
			await this.taxRepo.update({ sri_tax_code: targetSriTaxCode, deleted: false }, { is_default: false });
		}

		tax.code = nextCode;
		tax.type = nextType;
		tax.sri_percentage_code = nextSriPct;
		tax.sri_tax_code = targetSriTaxCode;
		if (dto.description !== undefined) tax.description = dto.description.trim();
		if (dto.percentage !== undefined) tax.percentage = Number(dto.percentage);
		if (dto.calculation_method !== undefined) tax.calculation_method = dto.calculation_method;
		if (dto.unit_amount !== undefined) tax.unit_amount = Number(dto.unit_amount);
		if (dto.base_type !== undefined) tax.base_type = dto.base_type;
		if (dto.applies_to_vat_base !== undefined) tax.applies_to_vat_base = Boolean(dto.applies_to_vat_base);
		if (dto.receives_prior_tax_base !== undefined) tax.receives_prior_tax_base = Boolean(dto.receives_prior_tax_base);
		if (dto.calculation_order !== undefined) tax.calculation_order = Number(dto.calculation_order);
		if (dto.verified !== undefined) tax.verified = Boolean(dto.verified);
		if (dto.status !== undefined) tax.status = dto.status;
		if (dto.is_default !== undefined) tax.is_default = Boolean(dto.is_default);
		if (userId) tax.updated_by = userId;

		return this.taxRepo.save(tax);
	}

	async toggleStatus(id: number, userId?: number): Promise<TaxOrmEntity> {
		const tax = await this.get(id);
		tax.status = tax.status === 'ACTIVO' ? 'INACTIVO' : 'ACTIVO';
		if (userId) tax.updated_by = userId;
		return this.taxRepo.save(tax);
	}

	async remove(id: number, userId?: number): Promise<{ success: true; message: string }> {
		const tax = await this.get(id);
		tax.deleted = true;
		tax.status = 'INACTIVO';
		if (userId) tax.updated_by = userId;
		await this.taxRepo.save(tax);
		return { success: true, message: 'Impuesto eliminado correctamente.' };
	}
}
