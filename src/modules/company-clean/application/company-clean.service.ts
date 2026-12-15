import {
	BadRequestException,
	ConflictException,
	Injectable,
	NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { CompanyOrmEntity } from 'src/modules/company/infrastructure/persistence/company.orm-entity';
import {
	CompanyCleanHistoryOrmEntity,
	CompanyCleanTableSummary,
} from '../infrastructure/persistence/company-clean-history.orm-entity';
import {
	buildCleanPlan,
	CatalogForeignKey,
	CatalogTableColumn,
	CleanPlanTableItem,
	discoverCompanyTables,
	mapCatalogModuleToCleanModule,
	NEVER_CLEAN_TABLES,
	quoteIdent,
	sortTablesForDeletion,
} from './company-clean.graph';
import {
	ExecuteCompanyCleanDto,
	ListCleanHistoryQueryDto,
} from './dto/company-clean.dto';

const SRI_DOCUMENT_TABLES = [
	'tab_invoice',
	'tab_credit_note',
	'tab_purchase_liquidation',
	'tab_retention',
] as const;

const STALE_IN_PROGRESS_MINUTES = 30;

export interface AuthenticatedAdminUser {
	user_id?: number;
	id?: number;
	sub?: number;
	name?: string;
	full_name?: string;
	username?: string;
	email?: string;
}

export interface CleanPlanResponse {
	company: {
		id: number;
		business_name: string;
		ruc: string;
		sri_environment: string;
	};
	has_in_progress: boolean;
	authorized_sri_docs_count: number;
	sri_production_warning: string | null;
	cycles: string[][];
	tables: CleanPlanTableItem[];
	summary: {
		total_tables: number;
		tables_to_clean: number;
		rows_to_delete: number;
	};
}

@Injectable()
export class CompanyCleanService {
	constructor(
		private readonly dataSource: DataSource,
		@InjectRepository(CompanyOrmEntity)
		private readonly companyRepo: Repository<CompanyOrmEntity>,
		@InjectRepository(CompanyCleanHistoryOrmEntity)
		private readonly historyRepo: Repository<CompanyCleanHistoryOrmEntity>,
	) {}

	private async markStaleInProgressAsFailed(): Promise<void> {
		const cutoff = new Date(Date.now() - STALE_IN_PROGRESS_MINUTES * 60 * 1000);
		await this.historyRepo
			.createQueryBuilder()
			.update(CompanyCleanHistoryOrmEntity)
			.set({
				status: 'FAILED',
				finished_at: new Date(),
				error_message:
					'Proceso interrumpido o tiempo máximo excedido (más de 30 minutos en progreso).',
			})
			.where('status = :status', { status: 'IN_PROGRESS' })
			.andWhere('started_at < :cutoff', { cutoff })
			.execute();
	}

	private async loadCatalogMetadata(): Promise<{
		publicTables: string[];
		columns: CatalogTableColumn[];
		foreignKeys: CatalogForeignKey[];
	}> {
		const tablesRaw = (await this.dataSource.query(
			`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name`,
		)) as Array<{ table_name: string }>;

		const columnsRaw = (await this.dataSource.query(
			`SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'`,
		)) as CatalogTableColumn[];

		const fkRaw = (await this.dataSource.query(`
			SELECT
				cls_child.relname AS child_table,
				a.attname AS child_column,
				cls_parent.relname AS parent_table,
				af.attname AS parent_column
			FROM pg_constraint c
			JOIN pg_namespace n ON n.oid = c.connamespace
			JOIN pg_class cls_child ON cls_child.oid = c.conrelid
			JOIN pg_class cls_parent ON cls_parent.oid = c.confrelid
			JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
			JOIN pg_attribute af ON af.attrelid = c.confrelid AND af.attnum = ANY(c.confkey)
			WHERE c.contype = 'f' AND n.nspname = 'public'
		`)) as CatalogForeignKey[];

		return {
			publicTables: tablesRaw.map((r) => r.table_name),
			columns: columnsRaw,
			foreignKeys: fkRaw,
		};
	}

	private async loadCompanyPlanModules(companyId: number): Promise<Set<string>> {
		const rows = (await this.dataSource.query(
			`
			SELECT DISTINCT m."code", m."description"
			FROM "tab_company_module" cm
			LEFT JOIN "tab_sub_module" sub
				ON sub."id" = cm."sub_module_id"
			JOIN "tab_module" m
				ON m."id" = COALESCE(cm."module_id", sub."module_id")
				AND m."enabled" = true
				AND m."deleted" = false
			WHERE cm."company_id" = $1
				AND cm."enabled" = true
				AND cm."deleted" = false
		`,
			[companyId],
		)) as Array<{ code: string; description: string }>;

		const allowed = new Set<string>();
		for (const r of rows) {
			const mapped = mapCatalogModuleToCleanModule(r.code, r.description);
			if (mapped) allowed.add(mapped);
		}
		return allowed;
	}

	private async countAuthorizedSriDocuments(
		companyId: number,
		publicTableSet: Set<string>,
	): Promise<number> {
		let total = 0;
		for (const table of SRI_DOCUMENT_TABLES) {
			if (!publicTableSet.has(table)) continue;
			const rows = (await this.dataSource.query(
				`SELECT COUNT(*)::int AS cnt FROM ${quoteIdent(table)} WHERE ${quoteIdent('company_id')} = $1 AND ${quoteIdent('sri_status')} = 'AUTHORIZED'`,
				[companyId],
			)) as Array<{ cnt: number }>;
			total += Number(rows?.[0]?.cnt || 0);
		}
		return total;
	}

	async getPlan(companyId: number): Promise<CleanPlanResponse> {
		const company = await this.companyRepo.findOne({
			where: { id: companyId, deleted: false },
		});
		if (!company) {
			throw new NotFoundException(`Empresa #${companyId} no encontrada.`);
		}

		await this.markStaleInProgressAsFailed();

		const inProgressCount = await this.historyRepo.count({
			where: { company_id: companyId, status: 'IN_PROGRESS' },
		});

		const { publicTables, columns, foreignKeys } = await this.loadCatalogMetadata();
		const allowedModules = await this.loadCompanyPlanModules(companyId);
		const allDiscovered = discoverCompanyTables(publicTables, columns, foreignKeys);
		const discovered =
			allowedModules.size > 0
				? allDiscovered.filter((t) => allowedModules.has(t.module))
				: [];

		const countsByTable = new Map<string, number>();
		for (const meta of discovered) {
			const rows = (await this.dataSource.query(
				`SELECT COUNT(*)::int AS cnt FROM ${quoteIdent(meta.table)} WHERE ${meta.where_sql}`,
				[companyId],
			)) as Array<{ cnt: number }>;
			countsByTable.set(meta.table, Number(rows?.[0]?.cnt || 0));
		}

		const { tables, cycles } = buildCleanPlan(discovered, countsByTable, foreignKeys);
		const tablesToClean = tables.filter((t) => !t.keep_by_default);
		const rowsToDelete = tablesToClean.reduce((acc, t) => acc + t.rows_before, 0);

		const publicSet = new Set(publicTables);
		const authorizedSriDocs =
			company.sri_environment === '2'
				? await this.countAuthorizedSriDocuments(companyId, publicSet)
				: 0;

		const sriProductionWarning =
			authorizedSriDocs > 0
				? `La empresa opera en ambiente de PRODUCCIÓN y tiene ${authorizedSriDocs} comprobante(s) autorizado(s) por el SRI. Borrar comprobantes autorizados puede dejar la numeración secuencial desalineada con el SRI.`
				: null;

		return {
			company: {
				id: company.id,
				business_name: company.business_name,
				ruc: company.ruc,
				sri_environment: company.sri_environment,
			},
			has_in_progress: inProgressCount > 0,
			authorized_sri_docs_count: authorizedSriDocs,
			sri_production_warning: sriProductionWarning,
			cycles,
			tables,
			summary: {
				total_tables: tables.length,
				tables_to_clean: tablesToClean.length,
				rows_to_delete: rowsToDelete,
			},
		};
	}

	async execute(
		dto: ExecuteCompanyCleanDto,
		user: AuthenticatedAdminUser,
	): Promise<CompanyCleanHistoryOrmEntity> {
		const company = await this.companyRepo.findOne({
			where: { id: dto.company_id, deleted: false },
		});
		if (!company) {
			throw new NotFoundException(`Empresa #${dto.company_id} no encontrada.`);
		}

		if (String(dto.confirmation || '').trim() !== String(company.ruc || '').trim()) {
			throw new BadRequestException(
				'La confirmación no coincide exactamente con el RUC de la empresa.',
			);
		}

		await this.markStaleInProgressAsFailed();

		const existingInProgress = await this.historyRepo.findOne({
			where: { company_id: dto.company_id, status: 'IN_PROGRESS' },
		});
		if (existingInProgress) {
			throw new ConflictException(
				`Ya existe una limpieza en curso (${existingInProgress.code}) para esta empresa.`,
			);
		}

		const { publicTables, columns, foreignKeys } = await this.loadCatalogMetadata();
		const allowedModules = await this.loadCompanyPlanModules(dto.company_id);
		const allDiscovered = discoverCompanyTables(publicTables, columns, foreignKeys);
		const discovered =
			allowedModules.size > 0
				? allDiscovered.filter((t) => allowedModules.has(t.module))
				: [];
		const keepSet = new Set<string>([...(dto.keep_tables || []), ...NEVER_CLEAN_TABLES]);

		const tablesToClean = discovered.filter((d) => !keepSet.has(d.table));
		if (tablesToClean.length === 0 && !dto.reset_sequences) {
			throw new BadRequestException(
				'No hay tablas seleccionadas para limpiar (todas se conservan).',
			);
		}

		// Regla 4: comprobantes autorizados en producción
		const cleansAnySriDoc = tablesToClean.some((t) =>
			(SRI_DOCUMENT_TABLES as readonly string[]).includes(t.table),
		);
		if (company.sri_environment === '2' && cleansAnySriDoc) {
			const authorizedCount = await this.countAuthorizedSriDocuments(
				dto.company_id,
				new Set(publicTables),
			);
			if (authorizedCount > 0 && dto.confirm_sri_production !== true) {
				throw new BadRequestException(
					`La empresa tiene ${authorizedCount} comprobante(s) autorizado(s) por el SRI en ambiente de producción. Borrar comprobantes autorizados puede dejar la numeración desalineada con el SRI. Confirme con confirm_sri_production: true para continuar.`,
				);
			}
		}

		// Regla 5: reinicio de secuencias solo explícito y nunca en producción
		if (dto.reset_sequences === true && company.sri_environment === '2') {
			throw new BadRequestException(
				'No se permite reiniciar las secuencias de puntos de emisión en ambiente de producción del SRI.',
			);
		}

		// Validar orden topológico y ciclos explícitos antes de abrir transacción
		const { ordered, cycles } = sortTablesForDeletion(
			tablesToClean.map((t) => t.table),
			foreignKeys,
		);
		if (cycles.length > 0) {
			const cycleDesc = cycles.map((c) => c.join(' -> ')).join(' | ');
			throw new ConflictException(
				`Se detectaron ciclos de claves foráneas que impiden determinar un orden seguro de borrado: ${cycleDesc}`,
			);
		}

		// Crear registro de historial IN_PROGRESS en conexión aparte (fuera de la transacción de borrado)
		const userId = Number(user?.user_id ?? user?.id ?? user?.sub ?? 0);
		let userName =
			user?.full_name || user?.name || user?.username || user?.email || '';
		if (!userName && userId > 0) {
			const userRows = (await this.dataSource.query(
				`SELECT "name_user", "last_name_user", "email" FROM "tab_users" WHERE "id" = $1 LIMIT 1`,
				[userId],
			)) as Array<{ name_user?: string; last_name_user?: string; email?: string }>;
			const u = userRows?.[0];
			if (u) {
				userName =
					`${u.name_user || ''} ${u.last_name_user || ''}`.trim() ||
					u.email ||
					'';
			}
		}
		if (!userName) userName = `Usuario #${userId}`;

		const tempCode = `T-${Date.now()}`;
		const historyDraft = this.historyRepo.create({
			code: tempCode,
			company_id: company.id,
			company_name: company.business_name,
			company_ruc: company.ruc,
			user_id: userId,
			user_name: userName,
			status: 'IN_PROGRESS',
			started_at: new Date(),
			finished_at: null,
			keep_tables: [...keepSet].sort(),
			summary: [],
			total_tables: 0,
			total_rows_deleted: 0,
			error_message: null,
		});
		const savedHistory = await this.historyRepo.save(historyDraft);
		savedHistory.code = `LIM-${String(savedHistory.id).padStart(4, '0')}`;
		await this.historyRepo.update(savedHistory.id, { code: savedHistory.code });

		// Ejecutar todo el borrado en UNA transacción atómica
		const queryRunner = this.dataSource.createQueryRunner();
		await queryRunner.connect();
		await queryRunner.startTransaction();

		const summary: CompanyCleanTableSummary[] = [];
		const metaByTable = new Map(tablesToClean.map((t) => [t.table, t]));

		try {
			for (const tableName of ordered) {
				const meta = metaByTable.get(tableName)!;
				const countRows = (await queryRunner.query(
					`SELECT COUNT(*)::int AS cnt FROM ${quoteIdent(tableName)} WHERE ${meta.where_sql}`,
					[company.id],
				)) as Array<{ cnt: number }>;
				const rowsBefore = Number(countRows?.[0]?.cnt || 0);

				let rowsDeleted = 0;
				if (rowsBefore > 0) {
					const deleteRes: unknown = await queryRunner.query(
						`DELETE FROM ${quoteIdent(tableName)} WHERE ${meta.where_sql}`,
						[company.id],
					);
					if (Array.isArray(deleteRes) && typeof deleteRes[1] === 'number') {
						rowsDeleted = deleteRes[1];
					} else if (
						deleteRes &&
						typeof deleteRes === 'object' &&
						'rowCount' in deleteRes &&
						typeof (deleteRes as { rowCount?: number }).rowCount === 'number'
					) {
						rowsDeleted = Number((deleteRes as { rowCount: number }).rowCount);
					} else {
						rowsDeleted = rowsBefore;
					}
				}

				summary.push({
					table: tableName,
					module: meta.module,
					rows_before: rowsBefore,
					rows_deleted: rowsDeleted,
				});
			}

			// Regla 5: reinicio de secuencias explícito solo en ambiente de pruebas ('1')
			if (
				dto.reset_sequences === true &&
				company.sri_environment === '1' &&
				publicTables.includes('tab_emission_point_sequence')
			) {
				await queryRunner.query(
					`UPDATE ${quoteIdent('tab_emission_point_sequence')} SET ${quoteIdent('correlative')} = 0 WHERE ${quoteIdent('company_id')} = $1`,
					[company.id],
				);
			}

			await queryRunner.commitTransaction();

			const totalRowsDeleted = summary.reduce((acc, s) => acc + s.rows_deleted, 0);
			await this.historyRepo.update(savedHistory.id, {
				status: 'COMPLETED',
				finished_at: new Date(),
				summary,
				total_tables: summary.length,
				total_rows_deleted: totalRowsDeleted,
			});

			return (await this.historyRepo.findOne({ where: { id: savedHistory.id } }))!;
		} catch (error) {
			await queryRunner.rollbackTransaction();
			const message = error instanceof Error ? error.message : String(error);
			await this.historyRepo.update(savedHistory.id, {
				status: 'FAILED',
				finished_at: new Date(),
				summary: [],
				total_tables: 0,
				total_rows_deleted: 0,
				error_message: message,
			});
			throw error;
		} finally {
			await queryRunner.release();
		}
	}

	async listHistory(query: ListCleanHistoryQueryDto) {
		await this.markStaleInProgressAsFailed();

		const page = Number(query.page || 1);
		const limit = Number(query.limit || 15);
		const skip = (page - 1) * limit;

		const qb = this.historyRepo
			.createQueryBuilder('h')
			.orderBy('h.created_at', 'DESC')
			.addOrderBy('h.id', 'DESC');

		if (query.company_id) {
			qb.andWhere('h.company_id = :companyId', { companyId: query.company_id });
		}
		if (query.status) {
			qb.andWhere('h.status = :status', { status: query.status });
		}
		if (query.from) {
			qb.andWhere('h.started_at >= :from', { from: `${query.from}T00:00:00.000Z` });
		}
		if (query.to) {
			qb.andWhere('h.started_at <= :to', { to: `${query.to}T23:59:59.999Z` });
		}

		const [items, total] = await qb.skip(skip).take(limit).getManyAndCount();

		// Totales para las tarjetas (respetando filtro de empresa y fechas si se enviaron)
		const statsQb = this.historyRepo
			.createQueryBuilder('h')
			.select('h.status', 'status')
			.addSelect('COUNT(*)::int', 'cnt')
			.groupBy('h.status');

		if (query.company_id) {
			statsQb.andWhere('h.company_id = :companyId', { companyId: query.company_id });
		}
		if (query.from) {
			statsQb.andWhere('h.started_at >= :from', { from: `${query.from}T00:00:00.000Z` });
		}
		if (query.to) {
			statsQb.andWhere('h.started_at <= :to', { to: `${query.to}T23:59:59.999Z` });
		}

		const rawStats = (await statsQb.getRawMany()) as Array<{ status: string; cnt: number }>;
		const counts = {
			total: 0,
			completed: 0,
			completed_with_errors: 0,
			failed: 0,
		};
		for (const row of rawStats) {
			const c = Number(row.cnt || 0);
			counts.total += c;
			if (row.status === 'COMPLETED') counts.completed += c;
			else if (row.status === 'COMPLETED_WITH_ERRORS') counts.completed_with_errors += c;
			else if (row.status === 'FAILED') counts.failed += c;
		}

		return {
			items,
			meta: {
				total,
				page,
				limit,
				totalPages: Math.max(1, Math.ceil(total / limit)),
			},
			stats: counts,
		};
	}

	async getHistoryDetail(id: number): Promise<CompanyCleanHistoryOrmEntity> {
		await this.markStaleInProgressAsFailed();

		const record = await this.historyRepo.findOne({ where: { id } });
		if (!record) {
			throw new NotFoundException(`Registro de limpieza #${id} no encontrado.`);
		}
		return record;
	}
}
