import {
	buildCleanPlan,
	CatalogForeignKey,
	CatalogTableColumn,
	CLEAN_COMPANY_DEFAULT_KEEP,
	discoverCompanyTables,
	sortTablesForDeletion,
} from './company-clean.graph';

describe('company-clean.graph', () => {
	const publicTables = [
		'tab_company',
		'tab_company_clean_history',
		'migrations',
		'tab_branch_company',
		'tab_invoice',
		'tab_invoice_detail',
		'tab_invoice_detail_tax',
		'tab_customer',
	];

	const columns: CatalogTableColumn[] = [
		{ table_name: 'tab_company', column_name: 'id' },
		{ table_name: 'tab_company_clean_history', column_name: 'company_id' },
		{ table_name: 'tab_branch_company', column_name: 'company_id' },
		{ table_name: 'tab_invoice', column_name: 'company_id' },
		{ table_name: 'tab_invoice_detail', column_name: 'invoice_id' },
		{ table_name: 'tab_invoice_detail_tax', column_name: 'invoice_detail_id' },
		{ table_name: 'tab_customer', column_name: 'company_id' },
	];

	const foreignKeys: CatalogForeignKey[] = [
		{
			child_table: 'tab_invoice_detail',
			child_column: 'invoice_id',
			parent_table: 'tab_invoice',
			parent_column: 'id',
		},
		{
			child_table: 'tab_invoice_detail_tax',
			child_column: 'invoice_detail_id',
			parent_table: 'tab_invoice_detail',
			parent_column: 'id',
		},
	];

	it('descubre tablas con company_id y sus hijas por FK excluyendo tab_company y tab_company_clean_history', () => {
		const discovered = discoverCompanyTables(publicTables, columns, foreignKeys);
		const names = discovered.map((d) => d.table);

		expect(names).toContain('tab_branch_company');
		expect(names).toContain('tab_invoice');
		expect(names).toContain('tab_invoice_detail');
		expect(names).toContain('tab_invoice_detail_tax');
		expect(names).toContain('tab_customer');
		expect(names).not.toContain('tab_company');
		expect(names).not.toContain('tab_company_clean_history');
		expect(names).not.toContain('migrations');

		const detailTax = discovered.find((d) => d.table === 'tab_invoice_detail_tax')!;
		expect(detailTax.has_company_id).toBe(false);
		expect(detailTax.where_sql).toContain('tab_invoice_detail');
		expect(detailTax.where_sql).toContain('tab_invoice');
		expect(detailTax.where_sql).toContain('$1');
	});

	it('ordena el borrado respetando claves foráneas (hijas antes que padres)', () => {
		const { ordered, cycles } = sortTablesForDeletion(
			['tab_invoice', 'tab_invoice_detail', 'tab_invoice_detail_tax'],
			foreignKeys,
		);

		expect(cycles).toEqual([]);
		expect(ordered.indexOf('tab_invoice_detail_tax')).toBeLessThan(
			ordered.indexOf('tab_invoice_detail'),
		);
		expect(ordered.indexOf('tab_invoice_detail')).toBeLessThan(
			ordered.indexOf('tab_invoice'),
		);
	});

	it('detecta y reporta explícitamente ciclos de claves foráneas', () => {
		const cyclicFks: CatalogForeignKey[] = [
			{ child_table: 'tab_a', child_column: 'b_id', parent_table: 'tab_b', parent_column: 'id' },
			{ child_table: 'tab_b', child_column: 'a_id', parent_table: 'tab_a', parent_column: 'id' },
		];

		const { cycles } = sortTablesForDeletion(['tab_a', 'tab_b'], cyclicFks);
		expect(cycles.length).toBeGreaterThan(0);
		expect(cycles[0]).toEqual(expect.arrayContaining(['tab_a', 'tab_b']));
	});

	it('construye el plan agrupado con conteos y marca keep_by_default según CLEAN_COMPANY_DEFAULT_KEEP', () => {
		const discovered = discoverCompanyTables(publicTables, columns, foreignKeys);
		const counts = new Map<string, number>([
			['tab_branch_company', 2],
			['tab_invoice', 10],
			['tab_invoice_detail', 25],
			['tab_invoice_detail_tax', 25],
			['tab_customer', 4],
		]);

		const plan = buildCleanPlan(discovered, counts, foreignKeys);
		expect(plan.cycles).toEqual([]);

		const branch = plan.tables.find((t) => t.table === 'tab_branch_company')!;
		const invoice = plan.tables.find((t) => t.table === 'tab_invoice')!;
		expect(branch.keep_by_default).toBe(
			CLEAN_COMPANY_DEFAULT_KEEP.includes('tab_branch_company'),
		);
		expect(branch.rows_before).toBe(2);
		expect(invoice.keep_by_default).toBe(false);
		expect(invoice.module).toBe('Ventas y Facturación');
	});
});
