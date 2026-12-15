import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CompanyOrmEntity } from '../../infrastructure/persistence/company.orm-entity';
import { CompanyModuleOrmEntity } from '../../infrastructure/persistence/company-module.orm-entity';

export interface CompanyModulesResult {
	companyId: number;
	moduleIds: number[];
	subModuleIds: number[];
}

@Injectable()
export class GetCompanyModulesUseCase {
	constructor(
		@InjectRepository(CompanyOrmEntity)
		private readonly companyRepo: Repository<CompanyOrmEntity>,
		@InjectRepository(CompanyModuleOrmEntity)
		private readonly companyModuleRepo: Repository<CompanyModuleOrmEntity>,
	) {}

	async execute(companyId: number): Promise<CompanyModulesResult> {
		const exists = await this.companyRepo.exists({
			where: { id: companyId, deleted: false },
		});
		if (!exists) {
			throw new NotFoundException(`Empresa #${companyId} no encontrada`);
		}

		const rows = await this.companyModuleRepo.find({
			where: { company: { id: companyId }, deleted: false, enabled: true },
			relations: ['module', 'subModule'],
		});

		const modSet = new Set<number>();
		const subSet = new Set<number>();

		for (const row of rows) {
			if (row.subModule?.id) {
				subSet.add(Number(row.subModule.id));
			} else if (row.module?.id) {
				modSet.add(Number(row.module.id));
			}
		}

		return {
			companyId,
			moduleIds: Array.from(modSet),
			subModuleIds: Array.from(subSet),
		};
	}
}
