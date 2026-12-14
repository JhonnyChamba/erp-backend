import { calculateInvoiceTaxes, TaxCatalogRule } from './tax-calculation.util';
import { buildInvoiceXml } from './sri-xml.builder';

const IVA_15: TaxCatalogRule = {
	id: 4,
	type: 'IVA',
	sri_tax_code: '2',
	sri_percentage_code: '4',
	name: 'IVA 15%',
	description: 'IVA 15%',
	rate: 15,
	calculation_method: 'PERCENTAGE',
	unit_amount: 0,
	applies_to_vat_base: false,
	receives_prior_tax_base: true,
	calculation_order: 20,
};

const IVA_5: TaxCatalogRule = {
	id: 5,
	type: 'IVA',
	sri_tax_code: '2',
	sri_percentage_code: '5',
	name: 'IVA 5%',
	description: 'IVA 5%',
	rate: 5,
	calculation_method: 'PERCENTAGE',
	unit_amount: 0,
	applies_to_vat_base: false,
	receives_prior_tax_base: true,
	calculation_order: 20,
};

const IVA_0: TaxCatalogRule = {
	id: 1,
	type: 'IVA',
	sri_tax_code: '2',
	sri_percentage_code: '0',
	name: 'IVA 0%',
	description: 'IVA 0%',
	rate: 0,
	calculation_method: 'PERCENTAGE',
	unit_amount: 0,
	applies_to_vat_base: false,
	receives_prior_tax_base: true,
	calculation_order: 20,
};

const IVA_NO_OBJETO: TaxCatalogRule = {
	id: 6,
	type: 'IVA',
	sri_tax_code: '2',
	sri_percentage_code: '6',
	name: 'No Objeto de IVA',
	description: 'No Objeto de IVA',
	rate: 0,
	calculation_method: 'PERCENTAGE',
	unit_amount: 0,
	applies_to_vat_base: false,
	receives_prior_tax_base: true,
	calculation_order: 20,
};

const IVA_EXENTO: TaxCatalogRule = {
	id: 7,
	type: 'IVA',
	sri_tax_code: '2',
	sri_percentage_code: '7',
	name: 'Exento de IVA',
	description: 'Exento de IVA',
	rate: 0,
	calculation_method: 'PERCENTAGE',
	unit_amount: 0,
	applies_to_vat_base: false,
	receives_prior_tax_base: true,
	calculation_order: 20,
};

const ICE_BEBIDAS_10: TaxCatalogRule = {
	id: 14,
	type: 'ICE',
	sri_tax_code: '3',
	sri_percentage_code: '3051',
	name: 'ICE Bebidas Azucaradas',
	description: 'ICE Bebidas Azucaradas',
	rate: 10,
	calculation_method: 'PERCENTAGE',
	unit_amount: 0,
	applies_to_vat_base: true,
	receives_prior_tax_base: false,
	calculation_order: 10,
};

const ICE_FUNDAS: TaxCatalogRule = {
	id: 18,
	type: 'ICE',
	sri_tax_code: '3',
	sri_percentage_code: '3680',
	name: 'ICE Fundas Plásticas',
	description: 'ICE Fundas Plásticas',
	rate: 0,
	calculation_method: 'SPECIFIC_PER_UNIT',
	unit_amount: 0.08,
	applies_to_vat_base: true,
	receives_prior_tax_base: false,
	calculation_order: 10,
};

const IRBPNR: TaxCatalogRule = {
	id: 19,
	type: 'IRBPNR',
	sri_tax_code: '5',
	sri_percentage_code: '5001',
	name: 'IRBPNR',
	description: 'IRBPNR',
	rate: 0,
	calculation_method: 'SPECIFIC_PER_UNIT',
	unit_amount: 0.02,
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

	it('calcula ICE específico usando tax_units cuando viene informado y quantity si no', () => {
		const res = calculateInvoiceTaxes([
			// Caja de 1 unidad vendida a $10.00 pero con 24 unidades tributables (tax_units = 24)
			{ quantity: 1, unit_price: 10, tax_units: 24, applied_taxes: [ICE_FUNDAS, IVA_15] },
		]);

		// ICE = 24 * 0.08 = 1.92; Base IVA = 10 + 1.92 = 11.92; IVA = round2(11.92 * 0.15) = 1.79
		expect(res.lines[0].taxes[0]).toMatchObject({ type: 'ICE', tax_base: 24, tax_value: 1.92 });
		expect(res.lines[0].taxes[1]).toMatchObject({ type: 'IVA', tax_base: 11.92, tax_value: 1.79 });
		expect(res.total).toBe(13.71);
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
		const INVENTED_IVA_7: TaxCatalogRule = {
			id: 999,
			type: 'IVA',
			sri_tax_code: '2',
			sri_percentage_code: '99',
			name: 'IVA 7% Ficticio',
			description: 'IVA 7%',
			rate: 7,
			calculation_method: 'PERCENTAGE',
			unit_amount: 0,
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
