import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { TaxCatalogOrmEntity } from '../infrastructure/persistence/tax-catalog.orm-entity';
import { CreateTaxCatalogDto, UpdateTaxCatalogDto } from './dto/tax-catalog.dto';

@Injectable()
export class TaxCatalogService {
	constructor(
		@InjectRepository(TaxCatalogOrmEntity)
		private readonly repo: Repository<TaxCatalogOrmEntity>,
	) {}

	async list(companyId?: number | null, includeDisabled = false) {
		const qb = this.repo
			.createQueryBuilder('t')
			.where('t.deleted = false');

		if (companyId) {
			qb.andWhere('(t.company_id IS NULL OR t.company_id = :companyId)', { companyId });
		} else {
			qb.andWhere('t.company_id IS NULL');
		}

		if (!includeDisabled) {
			qb.andWhere('t.enabled = true');
		}

		qb.orderBy('t.calculation_order', 'ASC').addOrderBy('t.id', 'ASC');
		return qb.getMany();
	}

	async findEnabledForCompanyByIds(ids: number[], companyId: number): Promise<TaxCatalogOrmEntity[]> {
		if (!ids.length) return [];
		return this.repo.find({
			where: [
				{ id: In(ids), company_id: IsNull(), enabled: true, deleted: false },
				{ id: In(ids), company_id: companyId, enabled: true, deleted: false },
			],
		});
	}

	async create(dto: CreateTaxCatalogDto, userId?: number) {
		const type = dto.type.trim().toUpperCase();
		const sriTaxCode = dto.sri_tax_code.trim();
		const sriPctCode = dto.sri_percentage_code.trim();
		const scopeCompanyId = dto.company_id ?? null;

		const existing = await this.repo.findOne({
			where: {
				company_id: scopeCompanyId === null ? IsNull() : scopeCompanyId,
				type,
				sri_percentage_code: sriPctCode,
				deleted: false,
			},
		});
		if (existing) {
			throw new ConflictException(`Ya existe un impuesto ${type} con código ${sriPctCode} en este alcance.`);
		}

		const entity = this.repo.create({
			company_id: scopeCompanyId,
			type,
			sri_tax_code: sriTaxCode,
			sri_percentage_code: sriPctCode,
			name: dto.name.trim(),
			description: dto.description.trim(),
			rate: Number(dto.rate ?? 0),
			calculation_method: dto.calculation_method || 'PERCENTAGE',
			unit_amount: Number(dto.unit_amount ?? 0),
			applies_to_vat_base: Boolean(dto.applies_to_vat_base ?? false),
			receives_prior_tax_base: Boolean(dto.receives_prior_tax_base ?? false),
			calculation_order: Number(dto.calculation_order ?? 10),
			enabled: dto.enabled ?? true,
			deleted: false,
			created_by: userId ?? null,
		});
		return this.repo.save(entity);
	}

	async update(id: number, dto: UpdateTaxCatalogDto, userId?: number) {
		const entity = await this.repo.findOne({ where: { id, deleted: false } });
		if (!entity) throw new NotFoundException('Impuesto no encontrado en el catálogo.');

		if (dto.type !== undefined) entity.type = dto.type.trim().toUpperCase();
		if (dto.sri_tax_code !== undefined) entity.sri_tax_code = dto.sri_tax_code.trim();
		if (dto.sri_percentage_code !== undefined) entity.sri_percentage_code = dto.sri_percentage_code.trim();
		if (dto.name !== undefined) entity.name = dto.name.trim();
		if (dto.description !== undefined) entity.description = dto.description.trim();
		if (dto.rate !== undefined) entity.rate = Number(dto.rate);
		if (dto.calculation_method !== undefined) entity.calculation_method = dto.calculation_method;
		if (dto.unit_amount !== undefined) entity.unit_amount = Number(dto.unit_amount);
		if (dto.applies_to_vat_base !== undefined) entity.applies_to_vat_base = Boolean(dto.applies_to_vat_base);
		if (dto.receives_prior_tax_base !== undefined) entity.receives_prior_tax_base = Boolean(dto.receives_prior_tax_base);
		if (dto.calculation_order !== undefined) entity.calculation_order = Number(dto.calculation_order);
		if (dto.enabled !== undefined) entity.enabled = Boolean(dto.enabled);
		if (userId) entity.updated_by = userId;

		return this.repo.save(entity);
	}

	async toggleStatus(id: number, userId?: number) {
		const entity = await this.repo.findOne({ where: { id, deleted: false } });
		if (!entity) throw new NotFoundException('Impuesto no encontrado en el catálogo.');
		entity.enabled = !entity.enabled;
		if (userId) entity.updated_by = userId;
		return this.repo.save(entity);
	}

	async remove(id: number, userId?: number) {
		const entity = await this.repo.findOne({ where: { id, deleted: false } });
		if (!entity) throw new NotFoundException('Impuesto no encontrado en el catálogo.');
		entity.deleted = true;
		entity.enabled = false;
		if (userId) entity.updated_by = userId;
		await this.repo.save(entity);
		return { success: true };
	}
}
