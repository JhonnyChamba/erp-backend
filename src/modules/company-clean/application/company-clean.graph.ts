export const CLEAN_COMPANY_DEFAULT_KEEP: readonly string[] = [
	'tab_company',
	'tab_users',
	'tab_users_company',
	'tab_role',
	'tab_role_module',
	'tab_role_template',
	'tab_permissions',
	'tab_branch_company',
	'tab_emission_point',
	'tab_emission_point_sequence',
	'tab_company_module',
	'tab_module',
	'tab_sub_module',
	'tab_taxes',
	'tab_document_types',
];

export const NEVER_CLEAN_TABLES: readonly string[] = [
	'tab_company',
	'tab_company_clean_history',
	'migrations',
	'typeorm_metadata',
];

export interface CatalogTableColumn {
	table_name: string;
	column_name: string;
}

export interface CatalogForeignKey {
	child_table: string;
	child_column: string;
	parent_table: string;
	parent_column: string;
}

export interface DiscoveredCompanyTable {
	table: string;
	module: string;
	has_company_id: boolean;
	keep_by_default: boolean;
	where_sql: string;
	depends_on: string[];
}

export interface CleanPlanTableItem {
	table: string;
	module: string;
	rows_before: number;
	keep_by_default: boolean;
	has_company_id: boolean;
	depends_on: string[];
}

export interface TopologicalSortResult {
	ordered: string[];
	cycles: string[][];
}

export function quoteIdent(identifier: string): string {
	return `"${String(identifier).replace(/"/g, '""')}"`;
}

export function mapCatalogModuleToCleanModule(
	code: string | null | undefined,
	description: string | null | undefined,
): string | null {
	const c = String(code || '').toUpperCase();
	const d = String(description || '').toLowerCase();
	if (c === 'MOD-001' || d.includes('venta') || d.includes('factur')) return 'Ventas y Facturación';
	if (c === 'MOD-002' || d.includes('compra')) return 'Compras';
	if (c === 'MOD-003' || d.includes('inventario')) return 'Inventario';
	if (c === 'MOD-006' || d.includes('configuraci')) return 'Configuración y Sistema';
	if (c === 'MOD-010' || d.includes('campeonato')) return 'Campeonato';
	if (d.includes('contacto') || d.includes('cliente') || d.includes('proveedor')) return 'Contactos';
	if (d.includes('talento') || d.includes('emplead') || d.includes('rrhh')) return 'Talento Humano';
	if (d.includes('cita') || d.includes('agenda')) return 'Agenda y Citas';
	if (d.includes('servicio') || d.includes('técnic') || d.includes('tecnic')) return 'Servicio Técnico';
	return null;
}

export function inferModuleName(tableName: string): string {
	const name = tableName.toLowerCase();
	if (
		name.startsWith('tab_invoice') ||
		name.startsWith('tab_credit_note') ||
		name.startsWith('tab_purchase_liquidation') ||
		name.startsWith('tab_retention') ||
		name.startsWith('tab_emission_point')
	) {
		return 'Ventas y Facturación';
	}
	if (name.startsWith('tab_purchase')) return 'Compras';
	if (name.startsWith('tab_inventory') || name === 'tab_items') return 'Inventario';
	if (
		name.startsWith('tab_customer') ||
		name.startsWith('tab_provider') ||
		name.startsWith('tab_seller') ||
		name.startsWith('tab_contact')
	) {
		return 'Contactos';
	}
	if (name.startsWith('tab_employee')) return 'Talento Humano';
	if (name.startsWith('tab_appointment')) return 'Agenda y Citas';
	if (name.startsWith('tab_work_order')) return 'Servicio Técnico';
	if (name.startsWith('tab_campeonato')) return 'Campeonato';
	if (
		name.startsWith('tab_company') ||
		name.startsWith('tab_branch') ||
		name.startsWith('tab_users') ||
		name.startsWith('tab_role') ||
		name.startsWith('tab_permission') ||
		name.startsWith('tab_plan') ||
		name.startsWith('tab_subscription') ||
		name.startsWith('tab_module') ||
		name.startsWith('tab_sub_module') ||
		name === 'tab_taxes' ||
		name === 'tab_document_types'
	) {
		return 'Configuración y Sistema';
	}
	return 'Otros Módulos';
}

export function discoverCompanyTables(
	publicTables: readonly string[],
	columns: readonly CatalogTableColumn[],
	foreignKeys: readonly CatalogForeignKey[],
	extraNeverClean: readonly string[] = [],
): DiscoveredCompanyTable[] {
	const neverSet = new Set<string>([...NEVER_CLEAN_TABLES, ...extraNeverClean]);
	const keepDefaultSet = new Set<string>(CLEAN_COMPANY_DEFAULT_KEEP);
	const validTableSet = new Set<string>(publicTables.filter((t) => !neverSet.has(t)));

	const companyIdTables = new Set<string>();
	for (const col of columns) {
		if (col.column_name === 'company_id' && validTableSet.has(col.table_name)) {
			companyIdTables.add(col.table_name);
		}
	}

	// Mapa de tabla -> cláusula WHERE parametrizada con $1 = company_id
	const whereMap = new Map<string, string>();
	for (const t of companyIdTables) {
		whereMap.set(t, `${quoteIdent('company_id')} = $1`);
	}

	// Propagar a tablas hijas que no tienen company_id pero dependen por FK de una tabla descubierta
	let added = true;
	while (added) {
		added = false;
		for (const fk of foreignKeys) {
			if (!validTableSet.has(fk.child_table)) continue;
			if (whereMap.has(fk.child_table)) continue;
			const parentWhere = whereMap.get(fk.parent_table);
			if (!parentWhere) continue;

			const subQuery = `SELECT ${quoteIdent(fk.parent_column)} FROM ${quoteIdent(fk.parent_table)} WHERE ${parentWhere}`;
			whereMap.set(fk.child_table, `${quoteIdent(fk.child_column)} IN (${subQuery})`);
			added = true;
		}
	}

	const discoveredSet = new Set<string>(whereMap.keys());
	const dependsOnMap = new Map<string, Set<string>>();
	for (const t of discoveredSet) {
		dependsOnMap.set(t, new Set<string>());
	}
	for (const fk of foreignKeys) {
		if (
			fk.child_table !== fk.parent_table &&
			discoveredSet.has(fk.child_table) &&
			discoveredSet.has(fk.parent_table)
		) {
			dependsOnMap.get(fk.child_table)!.add(fk.parent_table);
		}
	}

	return [...discoveredSet]
		.sort((a, b) => a.localeCompare(b))
		.map((table) => ({
			table,
			module: inferModuleName(table),
			has_company_id: companyIdTables.has(table),
			keep_by_default: keepDefaultSet.has(table),
			where_sql: whereMap.get(table)!,
			depends_on: [...(dependsOnMap.get(table) || [])].sort(),
		}));
}

/**
 * Ordena las tablas para borrado físico: primero las hijas, luego las padres.
 * Si hay ciclos de FK entre las tablas seleccionadas, los detecta y los reporta explícitamente.
 */
export function sortTablesForDeletion(
	targetTables: readonly string[],
	foreignKeys: readonly CatalogForeignKey[],
): TopologicalSortResult {
	const targetSet = new Set<string>(targetTables);
	// Arista child -> parent (child se borra antes que parent)
	const outEdges = new Map<string, Set<string>>();
	const inDegree = new Map<string, number>();

	for (const t of targetSet) {
		outEdges.set(t, new Set<string>());
		inDegree.set(t, 0);
	}

	for (const fk of foreignKeys) {
		if (
			fk.child_table === fk.parent_table ||
			!targetSet.has(fk.child_table) ||
			!targetSet.has(fk.parent_table)
		) {
			continue;
		}
		const children = outEdges.get(fk.child_table)!;
		if (!children.has(fk.parent_table)) {
			children.add(fk.parent_table);
			inDegree.set(fk.parent_table, (inDegree.get(fk.parent_table) || 0) + 1);
		}
	}

	const queue: string[] = [...targetSet].filter((t) => inDegree.get(t) === 0).sort();
	const ordered: string[] = [];

	while (queue.length > 0) {
		const current = queue.shift()!;
		ordered.push(current);

		const parents = [...(outEdges.get(current) || [])].sort();
		for (const parent of parents) {
			const nextDeg = (inDegree.get(parent) || 0) - 1;
			inDegree.set(parent, nextDeg);
			if (nextDeg === 0) {
				queue.push(parent);
				queue.sort();
			}
		}
	}

	if (ordered.length === targetSet.size) {
		return { ordered, cycles: [] };
	}

	// Extraer explícitamente los ciclos restantes
	const remaining = new Set<string>([...targetSet].filter((t) => !ordered.includes(t)));
	const cycles = extractCycles(remaining, outEdges);
	return { ordered, cycles };
}

function extractCycles(
	nodes: Set<string>,
	outEdges: Map<string, Set<string>>,
): string[][] {
	const cycles: string[][] = [];
	const visitedGlobal = new Set<string>();

	for (const start of [...nodes].sort()) {
		if (visitedGlobal.has(start)) continue;
		const path: string[] = [];
		const onStack = new Set<string>();

		const dfs = (u: string) => {
			visitedGlobal.add(u);
			path.push(u);
			onStack.add(u);

			for (const v of [...(outEdges.get(u) || [])].sort()) {
				if (!nodes.has(v)) continue;
				if (!visitedGlobal.has(v)) {
					dfs(v);
				} else if (onStack.has(v)) {
					const idx = path.indexOf(v);
					if (idx !== -1) {
						cycles.push([...path.slice(idx), v]);
					}
				}
			}

			path.pop();
			onStack.delete(u);
		};

		dfs(start);
	}

	if (cycles.length === 0 && nodes.size > 0) {
		cycles.push([...nodes].sort());
	}
	return cycles;
}

export function buildCleanPlan(
	discovered: readonly DiscoveredCompanyTable[],
	countsByTable: ReadonlyMap<string, number>,
	foreignKeys: readonly CatalogForeignKey[],
): { tables: CleanPlanTableItem[]; cycles: string[][] } {
	const tableNames = discovered.map((d) => d.table);
	const { ordered, cycles } = sortTablesForDeletion(tableNames, foreignKeys);
	const byName = new Map(discovered.map((d) => [d.table, d]));

	const orderedSet = new Set(ordered);
	const fullOrder = [...ordered, ...tableNames.filter((t) => !orderedSet.has(t))];

	const tables: CleanPlanTableItem[] = fullOrder.map((tableName) => {
		const meta = byName.get(tableName)!;
		return {
			table: meta.table,
			module: meta.module,
			rows_before: Number(countsByTable.get(meta.table) || 0),
			keep_by_default: meta.keep_by_default,
			has_company_id: meta.has_company_id,
			depends_on: meta.depends_on,
		};
	});

	return { tables, cycles };
}
