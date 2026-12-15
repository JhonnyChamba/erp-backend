import { BadRequestException, ConflictException } from '@nestjs/common';
import { CompanyCleanService } from './company-clean.service';

describe('CompanyCleanService', () => {
	const mockCompany = {
		id: 5,
		business_name: 'EMPRESA DEMO S.A.',
		ruc: '1790011223001',
		sri_environment: '1',
		deleted: false,
	};

	const createService = (overrides?: {
		company?: typeof mockCompany | null;
		inProgressRecord?: { id: number; code: string } | null;
		authorizedDocsCount?: number;
	}) => {
		const queriesExecuted: Array<{ sql: string; params?: unknown[] }> = [];

		const mockQueryRunner = {
			connect: jest.fn().mockResolvedValue(undefined),
			startTransaction: jest.fn().mockResolvedValue(undefined),
			commitTransaction: jest.fn().mockResolvedValue(undefined),
			rollbackTransaction: jest.fn().mockResolvedValue(undefined),
			release: jest.fn().mockResolvedValue(undefined),
			query: jest.fn().mockImplementation((sql: string, params?: unknown[]) => {
				queriesExecuted.push({ sql, params });
				if (sql.startsWith('SELECT COUNT')) {
					return Promise.resolve([{ cnt: 3 }]);
				}
				if (sql.startsWith('DELETE')) {
					return Promise.resolve([[], 3]);
				}
				return Promise.resolve([]);
			}),
		};

		const dataSource = {
			createQueryRunner: jest.fn().mockReturnValue(mockQueryRunner),
			query: jest.fn().mockImplementation((sql: string) => {
				if (sql.includes('information_schema.tables')) {
					return Promise.resolve([
						{ table_name: 'tab_company' },
						{ table_name: 'tab_invoice' },
						{ table_name: 'tab_invoice_detail' },
						{ table_name: 'tab_emission_point_sequence' },
						{ table_name: 'tab_campeonato_teams' },
					]);
				}
				if (sql.includes('information_schema.columns')) {
					return Promise.resolve([
						{ table_name: 'tab_invoice', column_name: 'company_id' },
						{ table_name: 'tab_invoice_detail', column_name: 'invoice_id' },
						{ table_name: 'tab_emission_point_sequence', column_name: 'company_id' },
						{ table_name: 'tab_campeonato_teams', column_name: 'company_id' },
					]);
				}
				if (sql.includes('tab_company_module')) {
					return Promise.resolve([{ code: 'MOD-001', description: 'Ventas y Facturación' }]);
				}
				if (sql.includes('pg_constraint')) {
					return Promise.resolve([
						{
							child_table: 'tab_invoice_detail',
							child_column: 'invoice_id',
							parent_table: 'tab_invoice',
							parent_column: 'id',
						},
					]);
				}
				if (sql.includes(`"sri_status" = 'AUTHORIZED'`)) {
					return Promise.resolve([{ cnt: overrides?.authorizedDocsCount ?? 0 }]);
				}
				return Promise.resolve([{ cnt: 0 }]);
			}),
		};

		const companyRepo = {
			findOne: jest.fn().mockResolvedValue(
				overrides && 'company' in overrides ? overrides.company : mockCompany,
			),
		};

		const qbMock = {
			update: jest.fn().mockReturnThis(),
			set: jest.fn().mockReturnThis(),
			where: jest.fn().mockReturnThis(),
			andWhere: jest.fn().mockReturnThis(),
			execute: jest.fn().mockResolvedValue({ affected: 0 }),
		};

		const historyRepo = {
			createQueryBuilder: jest.fn().mockReturnValue(qbMock),
			count: jest.fn().mockResolvedValue(overrides?.inProgressRecord ? 1 : 0),
			findOne: jest.fn().mockImplementation(({ where }: { where: { status?: string; id?: number } }) => {
				if (where.status === 'IN_PROGRESS') {
					return Promise.resolve(overrides?.inProgressRecord ?? null);
				}
				return Promise.resolve({
					id: where.id ?? 1,
					code: 'LIM-0001',
					status: 'COMPLETED',
					total_tables: 2,
					total_rows_deleted: 6,
				});
			}),
			create: jest.fn().mockImplementation((x) => x),
			save: jest.fn().mockImplementation((x) => Promise.resolve({ ...x, id: 1 })),
			update: jest.fn().mockResolvedValue({ affected: 1 }),
		};

		const service = new CompanyCleanService(
			dataSource as never,
			companyRepo as never,
			historyRepo as never,
		);

		return { service, mockQueryRunner, historyRepo, queriesExecuted };
	};

	it('rechaza con 400 cuando confirmation no coincide exactamente con el RUC', async () => {
		const { service } = createService();

		await expect(
			service.execute(
				{
					company_id: 5,
					keep_tables: [],
					confirmation: '9999999999001',
				},
				{ id: 1, name: 'Admin' },
			),
		).rejects.toThrow(BadRequestException);
	});

	it('rechaza con 409 cuando ya existe una limpieza IN_PROGRESS para la empresa', async () => {
		const { service } = createService({
			inProgressRecord: { id: 9, code: 'LIM-0009' },
		});

		await expect(
			service.execute(
				{
					company_id: 5,
					keep_tables: [],
					confirmation: '1790011223001',
				},
				{ id: 1, name: 'Admin' },
			),
		).rejects.toThrow(ConflictException);
	});

	it('exige confirm_sri_production en producción cuando hay comprobantes autorizados', async () => {
		const { service } = createService({
			company: { ...mockCompany, sri_environment: '2' },
			authorizedDocsCount: 2,
		});

		await expect(
			service.execute(
				{
					company_id: 5,
					keep_tables: ['tab_emission_point_sequence'],
					confirmation: '1790011223001',
				},
				{ id: 1, name: 'Admin' },
			),
		).rejects.toThrow(BadRequestException);
	});

	it('rechaza reset_sequences en ambiente de producción del SRI', async () => {
		const { service } = createService({
			company: { ...mockCompany, sri_environment: '2' },
			authorizedDocsCount: 0,
		});

		await expect(
			service.execute(
				{
					company_id: 5,
					keep_tables: [],
					confirmation: '1790011223001',
					reset_sequences: true,
				},
				{ id: 1, name: 'Admin' },
			),
		).rejects.toThrow(BadRequestException);
	});

	it('en getPlan lista solo las tablas de los módulos habilitados en el plan/suscripción de la empresa', async () => {
		const { service } = createService();
		const plan = await service.getPlan(5);
		const tableNames = plan.tables.map((t) => t.table);

		expect(tableNames).toContain('tab_invoice');
		expect(tableNames).toContain('tab_invoice_detail');
		expect(tableNames).not.toContain('tab_campeonato_teams');
	});

	it('ejecuta DELETE en orden topológico (hija antes que padre) dentro de una transacción y registra auditoría', async () => {
		const { service, mockQueryRunner, historyRepo, queriesExecuted } = createService();

		const res = await service.execute(
			{
				company_id: 5,
				keep_tables: ['tab_emission_point_sequence'],
				confirmation: '1790011223001',
				reset_sequences: false,
			},
			{ id: 1, name: 'Super Admin' },
		);

		expect(res.status).toBe('COMPLETED');
		expect(mockQueryRunner.startTransaction).toHaveBeenCalledTimes(1);
		expect(mockQueryRunner.commitTransaction).toHaveBeenCalledTimes(1);
		expect(mockQueryRunner.rollbackTransaction).not.toHaveBeenCalled();

		const deleteStatements = queriesExecuted
			.filter((q) => q.sql.startsWith('DELETE'))
			.map((q) => q.sql);
		expect(deleteStatements[0]).toContain('"tab_invoice_detail"');
		expect(deleteStatements[1]).toContain('"tab_invoice"');
		expect(queriesExecuted.some((q) => q.sql.includes('UPDATE "tab_emission_point_sequence"'))).toBe(
			false,
		);
		expect(historyRepo.update).toHaveBeenCalledWith(
			1,
			expect.objectContaining({ status: 'COMPLETED', total_tables: 2, total_rows_deleted: 6 }),
		);
	});
});
