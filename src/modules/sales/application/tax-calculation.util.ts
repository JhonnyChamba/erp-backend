export type TaxBaseType = 'MONETARY' | 'UNITS';

export interface TaxRuleInput {
	id: number;
	type: string;
	sri_tax_code: string;
	sri_percentage_code: string;
	description: string;
	percentage: number;
	calculation_method: 'PERCENTAGE' | 'SPECIFIC_PER_UNIT' | string;
	unit_amount: number;
	base_type: TaxBaseType | string;
	applies_to_vat_base: boolean;
	receives_prior_tax_base: boolean;
	calculation_order: number;
}

export interface InvoiceLineTaxInput {
	quantity: number;
	unit_price: number;
	discount?: number;
	tax_units?: number | null;
	applied_taxes: TaxRuleInput[];
}

export interface CalculatedDetailTax {
	tax_id: number;
	type: string;
	description: string;
	sri_tax_code: string;
	tax_code: string;
	tax_rate: number;
	base_type: TaxBaseType;
	tax_units: number | null;
	tax_base: number;
	tax_value: number;
}

export interface CalculatedInvoiceLine {
	subtotal: number;
	total: number;
	tax_total: number;
	taxes: CalculatedDetailTax[];
	raw_subtotal: number;
}

export interface CalculatedHeaderTax {
	tax_id: number;
	type: string;
	description: string;
	sri_tax_code: string;
	tax_code: string;
	tax_rate: number;
	base_type: TaxBaseType;
	tax_base: number;
	tax_value: number;
}

export interface CalculatedInvoiceTotals {
	lines: CalculatedInvoiceLine[];
	header_taxes: CalculatedHeaderTax[];
	subtotal: number;
	discount_total: number;
	tax_total: number;
	total: number;
}

export const round2 = (value: number): number => Number((Number.isFinite(value) ? value : 0).toFixed(2));

/**
 * Calcula los impuestos de una línea en orden ascendente por `calculation_order`,
 * usando `base_type` ('MONETARY' | 'UNITS') para definir `tax_base` sin lógica quemada por tipo.
 */
export function calculateInvoiceLineTaxes(line: InvoiceLineTaxInput): CalculatedInvoiceLine {
	const qty = Number(line.quantity || 0);
	const unitPrice = Number(line.unit_price || 0);
	const discount = Number(line.discount || 0);

	const rawSubtotal = Math.max(0, qty * unitPrice - discount);
	const subtotal = round2(rawSubtotal);

	const sortedRules = [...(line.applied_taxes || [])].sort(
		(a, b) => Number(a.calculation_order || 0) - Number(b.calculation_order || 0) || Number(a.id || 0) - Number(b.id || 0),
	);

	let extraVatBase = 0;
	let lineTaxTotal = 0;
	const taxes: CalculatedDetailTax[] = [];

	for (const rule of sortedRules) {
		const isSpecific = String(rule.calculation_method || '').toUpperCase() === 'SPECIFIC_PER_UNIT';
		const baseType: TaxBaseType = String(rule.base_type || 'MONETARY').toUpperCase() === 'UNITS' ? 'UNITS' : 'MONETARY';
		let baseRaw = 0;
		let taxRate = 0;
		let taxValue = 0;
		let taxUnitsOut: number | null = null;

		if (isSpecific) {
			const units = Math.max(0, line.tax_units !== undefined && line.tax_units !== null ? Number(line.tax_units) : qty);
			taxUnitsOut = units;
			taxRate = Number(rule.unit_amount || 0);
			taxValue = round2(units * taxRate);
			baseRaw = baseType === 'UNITS' ? units : rawSubtotal;
		} else {
			baseRaw = rule.receives_prior_tax_base ? rawSubtotal + extraVatBase : rawSubtotal;
			taxRate = Number(rule.percentage || 0);
			taxValue = round2((baseRaw * taxRate) / 100);
		}

		if (rule.applies_to_vat_base) {
			extraVatBase += taxValue;
		}

		lineTaxTotal += taxValue;
		taxes.push({
			tax_id: rule.id,
			type: rule.type,
			description: rule.description,
			sri_tax_code: rule.sri_tax_code,
			tax_code: rule.sri_percentage_code,
			tax_rate: taxRate,
			base_type: baseType,
			tax_units: taxUnitsOut,
			tax_base: round2(baseRaw),
			tax_value: taxValue,
		});
	}

	return {
		raw_subtotal: rawSubtotal,
		subtotal,
		tax_total: round2(lineTaxTotal),
		total: round2(rawSubtotal + lineTaxTotal),
		taxes,
	};
}

/**
 * Calcula líneas y resumen de impuestos de cabecera agrupados por
 * (type, sri_tax_code, tax_code, base_type, tax_rate), asegurando cuadre exacto con `total`.
 */
export function calculateInvoiceTaxes(lines: InvoiceLineTaxInput[]): CalculatedInvoiceTotals {
	const calculatedLines = lines.map((l) => calculateInvoiceLineTaxes(l));

	let rawSubtotalSum = 0;
	let discountSum = 0;
	let taxSum = 0;

	const headerMap = new Map<string, CalculatedHeaderTax>();

	lines.forEach((input, idx) => {
		const calc = calculatedLines[idx];
		rawSubtotalSum += calc.raw_subtotal;
		discountSum += Number(input.discount || 0);
		taxSum += calc.tax_total;

		for (const t of calc.taxes) {
			const key = `${t.type}|${t.sri_tax_code}|${t.tax_code}|${t.base_type}|${Number(t.tax_rate).toFixed(4)}`;
			const cur = headerMap.get(key) || {
				tax_id: t.tax_id,
				type: t.type,
				description: t.description,
				sri_tax_code: t.sri_tax_code,
				tax_code: t.tax_code,
				tax_rate: t.tax_rate,
				base_type: t.base_type,
				tax_base: 0,
				tax_value: 0,
			};
			cur.tax_base = round2(cur.tax_base + t.tax_base);
			cur.tax_value = round2(cur.tax_value + t.tax_value);
			headerMap.set(key, cur);
		}
	});

	const header_taxes = [...headerMap.values()];
	const subtotal = round2(rawSubtotalSum);
	const discount_total = round2(discountSum);
	const tax_total = round2(taxSum);
	const total = round2(rawSubtotalSum + taxSum);

	return {
		lines: calculatedLines,
		header_taxes,
		subtotal,
		discount_total,
		tax_total,
		total,
	};
}
