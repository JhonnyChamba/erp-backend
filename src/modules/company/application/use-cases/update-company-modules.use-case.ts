import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AccessControlService } from 'src/auth/access-control.service';
import { CompanyOrmEntity } from '../../infrastructure/persistence/company.orm-entity';
import { CompanyModuleOrmEntity } from '../../infrastructure/persistence/company-module.orm-entity';
import { RolesOrmEntity, RoleModuleOrmEntity } from 'src/modules/roles/infrastructure/persistence/roles.orm-entity';
import { UpdateCompanyModulesDto } from '../dto/update-company-modules.dto';
import { CompanyModulesResult } from './get-company-modules.use-case';

@Injectable()
export class UpdateCompanyModulesUseCase {
	constructor(
		@InjectRepository(CompanyOrmEntity)
		private readonly companyRepo: Repository<CompanyOrmEntity>,
		@InjectRepository(CompanyModuleOrmEntity)
		private readonly companyModuleRepo: Repository<CompanyModuleOrmEntity>,
		@InjectRepository(RolesOrmEntity)
		private readonly rolesRepo: Repository<RolesOrmEntity>,
		@InjectRepository(RoleModuleOrmEntity)
		private readonly roleModuleRepo: Repository<RoleModuleOrmEntity>,
	) {}

	async execute(
		companyId: number,
		dto: UpdateCompanyModulesDto,
		user: any,
	): Promise<CompanyModulesResult> {
		const exists = await this.companyRepo.exists({
			where: { id: companyId, deleted: false },
		});
		if (!exists) {
			throw new NotFoundException(`Empresa #${companyId} no encontrada`);
		}

		const moduleIds = Array.from(new Set((dto.moduleIds || []).map(Number).filter((n) => n > 0)));
		const subModuleIds = Array.from(new Set((dto.subModuleIds || []).map(Number).filter((n) => n > 0)));
		const userId = user?.user_id ? Number(user.user_id) : null;

		await this.companyModuleRepo.manager.transaction(async (manager) => {
			const cmRepo = manager.getRepository(CompanyModuleOrmEntity);

			// 1. Soft-delete de asignaciones previas de la empresa (sin DELETE físico)
			await cmRepo
				.createQueryBuilder()
				.update(CompanyModuleOrmEntity)
				.set({ deleted: true, enabled: false, updated_by: userId })
				.where('company_id = :companyId AND deleted = false', { companyId })
				.execute();

			// 2. Insertar módulos principales seleccionados
			for (const modId of moduleIds) {
				await cmRepo.save(
					cmRepo.create({
						company: { id: companyId } as any,
						module: { id: modId } as any,
						subModule: null,
						enabled: true,
						deleted: false,
						created_by: userId,
						updated_by: userId,
					}),
				);
			}

			// 3. Insertar submódulos seleccionados
			for (const subModId of subModuleIds) {
				await cmRepo.save(
					cmRepo.create({
						company: { id: companyId } as any,
						module: null,
						subModule: { id: subModId } as any,
						enabled: true,
						deleted: false,
						created_by: userId,
						updated_by: userId,
					}),
				);
			}

			// 4. Sincronizar roles de la empresa con los módulos permitidos
			await this.syncRolesWithCompanyModules(manager, companyId, moduleIds, subModuleIds);
		});

		AccessControlService.clearCache(companyId);

		return {
			companyId,
			moduleIds,
			subModuleIds,
		};
	}

	private async syncRolesWithCompanyModules(
		manager: any,
		companyId: number,
		moduleIds: number[],
		subModuleIds: number[],
	): Promise<void> {
		const rolesRepo = manager.getRepository(RolesOrmEntity);
		const roleModuleRepo = manager.getRepository(RoleModuleOrmEntity);

		const companyRoles: RolesOrmEntity[] = await rolesRepo.find({
			where: { company: { id: companyId }, deleted: false },
			relations: ['roleModules', 'roleModules.module', 'roleModules.subModule'],
		});

		const modSet = new Set(moduleIds);
		const subModSet = new Set(subModuleIds);

		for (const role of companyRoles) {
			const isAdmin =
				Boolean(role.is_company_admin) ||
				String(role.description || '').trim().toLowerCase().startsWith('administrador');

			// Deshabilitar en todos los roles los módulos/submódulos que ya no están marcados en la empresa
			for (const rm of role.roleModules || []) {
				if (rm.deleted) continue;
				const rmModId = rm.module?.id ? Number(rm.module.id) : null;
				const rmSubId = rm.subModule?.id ? Number(rm.subModule.id) : null;

				const stillAllowed = rmSubId
					? subModSet.has(rmSubId)
					: rmModId
					? modSet.has(rmModId)
					: false;

				if (!stillAllowed && (rm.has_access || rm.enabled)) {
					await roleModuleRepo.update(
						{ id: rm.id },
						{ has_access: false, enabled: false, deleted: true },
					);
				}
			}

			// Al rol Administrador se le conceden todos los módulos/submódulos marcados en la empresa
			if (isAdmin) {
				const existingModMap = new Map<number, RoleModuleOrmEntity>();
				const existingSubMap = new Map<number, RoleModuleOrmEntity>();

				for (const rm of role.roleModules || []) {
					if (rm.deleted) continue;
					if (rm.subModule?.id) existingSubMap.set(Number(rm.subModule.id), rm);
					else if (rm.module?.id) existingModMap.set(Number(rm.module.id), rm);
				}

				for (const mId of moduleIds) {
					const existing = existingModMap.get(mId);
					if (existing) {
						if (!existing.has_access || !existing.enabled) {
							await roleModuleRepo.update({ id: existing.id }, { has_access: true, enabled: true });
						}
					} else {
						await roleModuleRepo.save(
							roleModuleRepo.create({
								role: { id: role.id } as any,
								module: { id: mId } as any,
								subModule: null as any,
								has_access: true,
								enabled: true,
								deleted: false,
							}),
						);
					}
				}

				for (const smId of subModuleIds) {
					const existing = existingSubMap.get(smId);
					if (existing) {
						if (!existing.has_access || !existing.enabled) {
							await roleModuleRepo.update({ id: existing.id }, { has_access: true, enabled: true });
						}
					} else {
						await roleModuleRepo.save(
							roleModuleRepo.create({
								role: { id: role.id } as any,
								module: null as any,
								subModule: { id: smId } as any,
								has_access: true,
								enabled: true,
								deleted: false,
							}),
						);
					}
				}
			}
		}
	}
}
