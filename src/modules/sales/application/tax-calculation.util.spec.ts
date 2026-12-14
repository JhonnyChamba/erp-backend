import { calculateInvoiceTaxes, TaxRuleInput } from './tax-calculation.util';
import { buildInvoiceXml } from './sri-xml.builder';

const IVA_15: TaxRuleInput = {
	id: 4,
	type: 'IVA',
	sri_tax_code: '2',
	sri_percentage_code: '4',
	description: 'IVA 15%',
	percentage: 15,
	calculation_method: 'PERCENTAGE',
	unit_amount: 0,
	base_type: 'MONETARY',
	applies_to_vat_base: false,
	receives_prior_tax_base: true,
	calculation_order: 20,
};

const IVA_5: TaxRuleInput = {
	id: 5,
	type: 'IVA',
	sri_tax_code: '2',
	sri_percentage_code: '5',
	description: 'IVA 5%',
	percentage: 5,
	calculation_method: 'PERCENTAGE',
	unit_amount: 0,
	base_type: 'MONETARY',
	applies_to_vat_base: false,
	receives_prior_tax_base: true,
	calculation_order: 20,
};

const IVA_0: TaxRuleInput = {
	id: 1,
	type: 'IVA',
	sri_tax_code: '2',
	sri_percentage_code: '0',
	description: 'IVA 0%',
	percentage: 0,
	calculation_method: 'PERCENTAGE',
	unit_amount: 0,
	base_type: 'MONETARY',
	applies_to_vat_base: false,
	receives_prior_tax_base: true,
	calculation_order: 20,
};

const IVA_NO_OBJETO: TaxRuleInput = {
	id: 6,
	type: 'IVA',
	sri_tax_code: '2',
	sri_percentage_code: '6',
	description: 'No Objeto de IVA',
	percentage: 0,
	calculation_method: 'PERCENTAGE',
	unit_amount: 0,
	base_type: 'MONETARY',
	applies_to_vat_base: false,
	receives_prior_tax_base: true,
	calculation_order: 20,
};

const IVA_EXENTO: TaxRuleInput = {
	id: 7,
	type: 'IVA',
	sri_tax_code: '2',
	sri_percentage_code: '7',
	description: 'Exento de IVA',
	percentage: 0,
	calculation_method: 'PERCENTAGE',
	unit_amount: 0,
	base_type: 'MONETARY',
	applies_to_vat_base: false,
	receives_prior_tax_base: true,
	calculation_order: 20,
};

const ICE_BEBIDAS_10: TaxRuleInput = {
	id: 14,
	type: 'ICE',
	sri_tax_code: '3',
	sri_percentage_code: '3051',
	description: 'ICE Bebidas Azucaradas',
	percentage: 10,
	calculation_method: 'PERCENTAGE',
	unit_amount: 0,
	base_type: 'MONETARY',
	applies_to_vat_base: true,
	receives_prior_tax_base: false,
	calculation_order: 10,
};

const ICE_FUNDAS: TaxRuleInput = {
	id: 18,
	type: 'ICE',
	sri_tax_code: '3',
	sri_percentage_code: '3680',
	description: 'ICE Fundas Plásticas',
	percentage: 0,
	calculation_method: 'SPECIFIC_PER_UNIT',
	unit_amount: 0.08,
	base_type: 'MONETARY',
	applies_to_vat_base: true,
	receives_prior_tax_base: false,
	calculation_order: 10,
};

const IRBPNR: TaxRuleInput = {
	id: 19,
	type: 'IRBPNR',
	sri_tax_code: '5',
	sri_percentage_code: '5001',
	description: 'IRBPNR',
	percentage: 0,
	calculation_method: 'SPECIFIC_PER_UNIT',
	unit_amount: 0.02,
	base_type: 'UNITS',
	applies_to_vat_base: false,
	receives_prior_tax_base: false,
	calculation_order: 30,
};

const mockCompany: any = {
	ruc: '1790013820001',
	business_name: 'EMPRESA PRUEBA S.A.',
	trade_name: 'PRUEBA',
	address_matriz: 'Av. Amazonas N12-34',
	sri_environment: '1',
	obligated_accounting: true,
	tax_regime: 'GENERAL',
};

describe('tax-calculation.util & buildInvoiceXml', () => {
	it('calcula IVA 15% solo y produce el mismo XML de regresión que el esquema anterior', () => {
		const res = calculateInvoiceTaxes([
			{ quantity: 2, unit_price: 50, discount: 10, applied_taxes: [IVA_15] },
		]);

		// 2 * 50 - 10 = 90.00; IVA 15% = 13.50; Total = 103.50
		expect(res.subtotal).toBe(90);
		expect(res.discount_total).toBe(10);
		expect(res.tax_total).toBe(13.5);
		expect(res.total).toBe(103.5);
		expect(res.header_taxes).toHaveLength(1);
		expect(res.header_taxes[0]).toMatchObject({
			sri_tax_code: '2',
			tax_code: '4',
			tax_rate: 15,
			tax_base: 90,
			tax_value: 13.5,
		});

		const xml = buildInvoiceXml(
			{
				access_key: '1412202601179001382000110010010000000011234567810',
				establishment: '001',
				emission_point: '001',
				sequential: '000000001',
				issue_date: '2026-12-14',
				customer_id_type: '07',
				customer_id_number: '9999999999999',
				customer_name: 'CONSUMIDOR FINAL',
				payment_method: '01',
				subtotal: res.subtotal,
				discount_total: res.discount_total,
				tax_total: res.tax_total,
				total: res.total,
				taxes: res.header_taxes,
				details: [
					{
						code: 'P001',
						description: 'Producto prueba',
						quantity: 2,
						unit_price: 50,
						discount: 10,
						subtotal: res.lines[0].subtotal,
						total: res.lines[0].total,
						taxes: res.lines[0].taxes,
					},
				],
			} as any,
			mockCompany,
		);

		expect(xml).toContain(
			'<totalConImpuestos><totalImpuesto><codigo>2</codigo><codigoPorcentaje>4</codigoPorcentaje><baseImponible>90.00</baseImponible><valor>13.50</valor></totalImpuesto></totalConImpuestos>',
		);
		expect(xml).toContain(
			'<impuestos><impuesto><codigo>2</codigo><codigoPorcentaje>4</codigoPorcentaje><tarifa>15.00</tarifa><baseImponible>90.00</baseImponible><valor>13.50</valor></impuesto></impuestos>',
		);
		expect(xml).toContain('<importeTotal>103.50</importeTotal>');
	});

	it('calcula IVA 15% + IVA 5% en líneas distintas', () => {
		const res = calculateInvoiceTaxes([
			{ quantity: 1, unit_price: 100, discount: 0, applied_taxes: [IVA_15] },
			{ quantity: 2, unit_price: 50, discount: 0, applied_taxes: [IVA_5] },
		]);

		expect(res.subtotal).toBe(200);
		expect(res.tax_total).toBe(20); // 15 + 5
		expect(res.total).toBe(220);
		expect(res.header_taxes).toHaveLength(2);
	});

	it('distingue IVA 0%, No Objeto (6) y Exento (7) en el resumen', () => {
		const res = calculateInvoiceTaxes([
			{ quantity: 1, unit_price: 10, applied_taxes: [IVA_0] },
			{ quantity: 1, unit_price: 20, applied_taxes: [IVA_NO_OBJETO] },
			{ quantity: 1, unit_price: 30, applied_taxes: [IVA_EXENTO] },
		]);

		expect(res.subtotal).toBe(60);
		expect(res.tax_total).toBe(0);
		expect(res.total).toBe(60);
		expect(res.header_taxes.map((h) => h.tax_code)).toEqual(['0', '6', '7']);
	});

	it('incluye ICE ad valorem en la base imponible del IVA', () => {
		// Base 100.00 -> ICE 10% = 10.00 -> Base IVA = 110.00 -> IVA 15% = 16.50 -> Total = 126.50
		const res = calculateInvoiceTaxes([
			{ quantity: 1, unit_price: 100, applied_taxes: [IVA_15, ICE_BEBIDAS_10] }, // incluso si llegan desordenados
		]);

		expect(res.lines[0].taxes[0]).toMatchObject({ type: 'ICE', tax_base: 100, tax_value: 10 });
		expect(res.lines[0].taxes[1]).toMatchObject({ type: 'IVA', tax_base: 110, tax_value: 16.5 });
		expect(res.tax_total).toBe(26.5);
		expect(res.total).toBe(126.5);
	});

	it('calcula ICE específico con tax_units para ambos valores de base_type (MONETARY y UNITS) y genera el XML correspondiente', () => {
		// 1. Caso base_type = 'MONETARY': tax_value usa tax_units (24 * 0.08 = 1.92), pero baseImponible XML es monetaria (10.00)
		const resMonetary = calculateInvoiceTaxes([
			{ quantity: 1, unit_price: 10, tax_units: 24, applied_taxes: [ICE_FUNDAS, IVA_15] },
		]);

		expect(resMonetary.lines[0].taxes[0]).toMatchObject({
			type: 'ICE',
			base_type: 'MONETARY',
			tax_units: 24,
			tax_base: 10,
			tax_value: 1.92,
		});
		expect(resMonetary.lines[0].taxes[1]).toMatchObject({
			type: 'IVA',
			base_type: 'MONETARY',
			tax_units: null,
			tax_base: 11.92,
			tax_value: 1.79,
		});
		expect(resMonetary.total).toBe(13.71);

		const xmlMonetary = buildInvoiceXml(
			{
				access_key: '1412202601179001382000110010010000000031234567810',
				establishment: '001',
				emission_point: '001',
				sequential: '000000003',
				issue_date: '2026-12-14',
				customer_id_type: '07',
				customer_id_number: '9999999999999',
				customer_name: 'CONSUMIDOR FINAL',
				payment_method: '01',
				subtotal: resMonetary.subtotal,
				discount_total: resMonetary.discount_total,
				tax_total: resMonetary.tax_total,
				total: resMonetary.total,
				taxes: resMonetary.header_taxes,
				details: [
					{
						code: 'P003',
						description: 'Caja fundas',
						quantity: 1,
						unit_price: 10,
						discount: 0,
						subtotal: resMonetary.lines[0].subtotal,
						total: resMonetary.lines[0].total,
						taxes: resMonetary.lines[0].taxes,
					},
				],
			} as any,
			mockCompany,
		);
		expect(xmlMonetary).toContain('<codigo>3</codigo><codigoPorcentaje>3680</codigoPorcentaje><tarifa>0.08</tarifa><baseImponible>10.00</baseImponible><valor>1.92</valor>');
		expect(xmlMonetary).toContain('<totalImpuesto><codigo>3</codigo><codigoPorcentaje>3680</codigoPorcentaje><baseImponible>10.00</baseImponible><valor>1.92</valor></totalImpuesto>');

		// 2. Caso base_type = 'UNITS': tax_value sigue siendo 24 * 0.08 = 1.92, y baseImponible XML es las unidades (24.00)
		const ICE_FUNDAS_UNITS: TaxRuleInput = { ...ICE_FUNDAS, base_type: 'UNITS' };
		const resUnits = calculateInvoiceTaxes([
			{ quantity: 1, unit_price: 10, tax_units: 24, applied_taxes: [ICE_FUNDAS_UNITS, IVA_15] },
		]);

		expect(resUnits.lines[0].taxes[0]).toMatchObject({
			type: 'ICE',
			base_type: 'UNITS',
			tax_units: 24,
			tax_base: 24,
			tax_value: 1.92,
		});
		const xmlUnits = buildInvoiceXml(
			{
				access_key: '1412202601179001382000110010010000000041234567810',
				establishment: '001',
				emission_point: '001',
				sequential: '000000004',
				issue_date: '2026-12-14',
				customer_id_type: '07',
				customer_id_number: '9999999999999',
				customer_name: 'CONSUMIDOR FINAL',
				payment_method: '01',
				subtotal: resUnits.subtotal,
				discount_total: resUnits.discount_total,
				tax_total: resUnits.tax_total,
				total: resUnits.total,
				taxes: resUnits.header_taxes,
				details: [
					{
						code: 'P004',
						description: 'Caja fundas unidades',
						quantity: 1,
						unit_price: 10,
						discount: 0,
						subtotal: resUnits.lines[0].subtotal,
						total: resUnits.lines[0].total,
						taxes: resUnits.lines[0].taxes,
					},
				],
			} as any,
			mockCompany,
		);
		expect(xmlUnits).toContain('<codigo>3</codigo><codigoPorcentaje>3680</codigoPorcentaje><tarifa>0.08</tarifa><baseImponible>24.00</baseImponible><valor>1.92</valor>');
		expect(xmlUnits).toContain('<totalImpuesto><codigo>3</codigo><codigoPorcentaje>3680</codigoPorcentaje><baseImponible>24.00</baseImponible><valor>1.92</valor></totalImpuesto>');
	});

	it('calcula IRBPNR por unidad sin integrarlo a la base imponible del IVA', () => {
		// 5 botellas a $1.00 = $5.00; IRBPNR = 5 * 0.02 = 0.10; IVA 15% sobre $5.00 = 0.75; Total = 5.85
		const res = calculateInvoiceTaxes([
			{ quantity: 5, unit_price: 1, applied_taxes: [IRBPNR, IVA_15] },
		]);

		expect(res.lines[0].taxes[0]).toMatchObject({ type: 'IVA', tax_base: 5, tax_value: 0.75 });
		expect(res.lines[0].taxes[1]).toMatchObject({ type: 'IRBPNR', tax_base: 5, tax_value: 0.1 });
		expect(res.tax_total).toBe(0.85);
		expect(res.total).toBe(5.85);
	});

	it('maneja descuentos y centavos de redondeo manteniendo cuadre exacto con importeTotal', () => {
		const res = calculateInvoiceTaxes([
			{ quantity: 3, unit_price: 1.3333, discount: 0.5, applied_taxes: [IVA_15] },
			{ quantity: 1, unit_price: 10.17, discount: 0.1, applied_taxes: [IVA_15] },
		]);

		const headerSum = Number(res.header_taxes.reduce((acc, t) => acc + t.tax_value, 0).toFixed(2));
		expect(headerSum).toBe(res.tax_total);
		expect(Number((res.subtotal + res.tax_total).toFixed(2))).toBe(res.total);
	});

	it('soporta un impuesto dinámico nuevo (ej. IVA 7% ficticio) en cálculo y XML sin tocar código', () => {
		const INVENTED_IVA_7: TaxRuleInput = {
			id: 999,
			type: 'IVA',
			sri_tax_code: '2',
			sri_percentage_code: '99',
			description: 'IVA 7%',
			percentage: 7,
			calculation_method: 'PERCENTAGE',
			unit_amount: 0,
			base_type: 'MONETARY',
			applies_to_vat_base: false,
			receives_prior_tax_base: true,
			calculation_order: 20,
		};

		const res = calculateInvoiceTaxes([
			{ quantity: 1, unit_price: 100, applied_taxes: [INVENTED_IVA_7] },
		]);

		expect(res.tax_total).toBe(7);
		expect(res.total).toBe(107);

		const xml = buildInvoiceXml(
			{
				access_key: '1412202601179001382000110010010000000021234567810',
				establishment: '001',
				emission_point: '001',
				sequential: '000000002',
				issue_date: '2026-12-14',
				customer_id_type: '07',
				customer_id_number: '9999999999999',
				customer_name: 'CONSUMIDOR FINAL',
				payment_method: '01',
				subtotal: res.subtotal,
				discount_total: res.discount_total,
				tax_total: res.tax_total,
				total: res.total,
				taxes: res.header_taxes,
				details: [
					{
						code: 'P002',
						description: 'Producto dinámico',
						quantity: 1,
						unit_price: 100,
						discount: 0,
						subtotal: res.lines[0].subtotal,
						total: res.lines[0].total,
						taxes: res.lines[0].taxes,
					},
				],
			} as any,
			mockCompany,
		);

		expect(xml).toContain('<codigo>2</codigo><codigoPorcentaje>99</codigoPorcentaje><tarifa>7.00</tarifa><baseImponible>100.00</baseImponible><valor>7.00</valor>');
		expect(xml).toContain('<totalImpuesto><codigo>2</codigo><codigoPorcentaje>99</codigoPorcentaje><baseImponible>100.00</baseImponible><valor>7.00</valor></totalImpuesto>');
	});
});
