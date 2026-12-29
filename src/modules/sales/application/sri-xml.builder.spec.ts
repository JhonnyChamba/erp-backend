import { buildInvoiceXml } from './sri-xml.builder';

describe('sri-xml.builder', () => {
	const baseCompany = {
		business_name: 'EMPRESA DEMO S.A.',
		trade_name: 'EMPRESA DEMO',
		ruc: '1790016919001',
		address_matriz: 'Av. Principal 123',
		sri_environment: '1',
		obligated_accounting: true,
	} as any;

	const baseDetails = [
		{
			code: 'SRV-001',
			description: 'Servicio',
			quantity: 1,
			unit_price: 100,
			discount: 0,
			subtotal: 100,
			taxes: [
				{
					sri_tax_code: '2',
					tax_code: '4',
					tax_rate: 15,
					tax_base: 100,
					tax_value: 15,
				},
			],
		},
	] as any;

	const baseInvoice = {
		establishment: '001',
		emission_point: '001',
		sequential: '000000001',
		issue_date: '2026-12-29',
		access_key: '2912202601179001691900110010010000000011234567819',
		customer_id_type: '04',
		customer_id_number: '1710034065001',
		customer_name: 'CLIENTE DEMO',
		customer_address: 'Quito',
		subtotal: 100,
		discount_total: 0,
		tax_total: 15,
		total: 115,
		payment_method: '01',
		details: baseDetails,
		taxes: [
			{
				sri_tax_code: '2',
				tax_code: '4',
				tax_rate: 15,
				tax_base: 100,
				tax_value: 15,
			},
		],
	} as any;

	it('genera un único <pago> por compatibilidad cuando payments es null', () => {
		const xml = buildInvoiceXml(baseInvoice, baseCompany);
		expect(xml).toContain('<pagos><pago><formaPago>01</formaPago><total>115.00</total></pago></pagos>');
	});

	it('genera múltiples <pago> con plazo y unidadTiempo cuando se envían', () => {
		const xml = buildInvoiceXml(
			{
				...baseInvoice,
				payments: [
					{ formaPago: '01', total: 55 },
					{ formaPago: '19', total: 60, plazo: 30, unidadTiempo: 'dias' },
				],
			},
			baseCompany,
		);
		expect(xml).toContain('<pago><formaPago>01</formaPago><total>55.00</total></pago>');
		expect(xml).toContain(
			'<pago><formaPago>19</formaPago><total>60.00</total><plazo>30</plazo><unidadTiempo>dias</unidadTiempo></pago>',
		);
	});

	it('maneja <agenteRetencion> y <contribuyenteRimpe> en infoTributaria en el orden oficial del SRI', () => {
		const xmlNone = buildInvoiceXml(baseInvoice, baseCompany);
		expect(xmlNone).not.toContain('<agenteRetencion>');
		expect(xmlNone).not.toContain('<contribuyenteRimpe>');

		const xmlOnlyAgent = buildInvoiceXml(baseInvoice, {
			...baseCompany,
			retention_agent: '1',
		});
		expect(xmlOnlyAgent).toContain('<agenteRetencion>1</agenteRetencion></infoTributaria>');
		expect(xmlOnlyAgent).not.toContain('<contribuyenteRimpe>');

		const xmlOnlyRimpe = buildInvoiceXml(baseInvoice, {
			...baseCompany,
			tax_regime: 'RIMPE_EMPRENDEDOR',
		});
		expect(xmlOnlyRimpe).not.toContain('<agenteRetencion>');
		expect(xmlOnlyRimpe).toContain('<contribuyenteRimpe>CONTRIBUYENTE RÉGIMEN RIMPE</contribuyenteRimpe></infoTributaria>');

		const xmlBoth = buildInvoiceXml(baseInvoice, {
			...baseCompany,
			retention_agent: '1',
			tax_regime: 'RIMPE_EMPRENDEDOR',
		});
		expect(xmlBoth).toContain(
			'<agenteRetencion>1</agenteRetencion><contribuyenteRimpe>CONTRIBUYENTE RÉGIMEN RIMPE</contribuyenteRimpe></infoTributaria>',
		);
		expect(xmlBoth.indexOf('<agenteRetencion>')).toBeLessThan(xmlBoth.indexOf('<contribuyenteRimpe>'));
	});
});
