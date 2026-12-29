import { InvoiceOrmEntity } from '../infrastructure/persistence/invoice.orm-entity';
import { CreditNoteOrmEntity } from '../infrastructure/persistence/credit-note.orm-entity';
import { CompanyOrmEntity } from 'src/modules/company/infrastructure/persistence/company.orm-entity';

const esc = (v: any) =>
	String(v ?? '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.trim();

const money = (v: any) => Number(v || 0).toFixed(2);

// Código de porcentaje IVA según ficha técnica SRI (tabla 17)
const IVA_CODES: Record<number, string> = { 0: '0', 5: '5', 12: '2', 13: '10', 14: '3', 15: '4' };

/** Indica si la tarifa de IVA tiene un código de porcentaje conocido para el SRI. */
export const isSupportedIvaRate = (rate: number): boolean => Object.prototype.hasOwnProperty.call(IVA_CODES, Number(rate));

// Una tarifa sin código conocido se rechaza: enviarla con el código de otra tarifa generaría un comprobante incorrecto.
const ivaCode = (rate: number): string => {
	const code = IVA_CODES[Number(rate)];
	if (code === undefined) {
		throw new Error(`La tarifa de IVA ${rate}% no tiene un código de porcentaje del SRI configurado.`);
	}
	return code;
};

const formatDateInEcuador = (d: Date): string =>
	new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

/** Fecha actual (YYYY-MM-DD) en la zona horaria de Ecuador continental, que es la que rige la fecha de emisión. */
export const todayInEcuador = (): string => formatDateInEcuador(new Date());

const ddmmyyyy = (d: string | Date) => {
	const s = typeof d === 'string' ? d.slice(0, 10) : formatDateInEcuador(d);
	const [y, m, day] = s.split('-');
	return `${day}/${m}/${y}`;
};

const tag = (name: string, value: any) => `<${name}>${esc(value)}</${name}>`;

/**
 * Genera el XML de factura (versión 1.1.0) en forma canónica: sin espacios entre
 * etiquetas ni etiquetas vacías autocerradas, requisito para que la firma sea válida.
 */
export function buildInvoiceXml(inv: InvoiceOrmEntity, company: CompanyOrmEntity): string {
	if (!company.address_matriz) {
		throw new Error('Completa la dirección de matriz de la empresa (Configuración > Empresas > Datos SRI).');
	}
	if (!/^\d{13}$/.test(company.ruc || '')) {
		throw new Error('El RUC de la empresa debe tener 13 dígitos.');
	}
	if (!inv.access_key || inv.access_key.length !== 49) {
		throw new Error('La factura no tiene clave de acceso válida.');
	}

	const details = inv.details || [];
	const headerTaxes = inv.taxes || [];

	const totalImpuestos = headerTaxes
		.map(
			(t) =>
				`<totalImpuesto>${tag('codigo', t.sri_tax_code)}${tag('codigoPorcentaje', t.tax_code)}` +
				`${tag('baseImponible', money(t.tax_base))}${tag('valor', money(t.tax_value))}</totalImpuesto>`,
		)
		.join('');

	let rimpe = '';
	if (company.tax_regime === 'RIMPE_EMPRENDEDOR') {
		rimpe = tag('contribuyenteRimpe', 'CONTRIBUYENTE RÉGIMEN RIMPE');
	} else if (company.tax_regime === 'RIMPE_NEGOCIO_POPULAR') {
		rimpe = tag('contribuyenteRimpe', 'CONTRIBUYENTE NEGOCIO POPULAR - RÉGIMEN RIMPE');
	}

	const infoTributaria =
		`<infoTributaria>${tag('ambiente', company.sri_environment || '1')}${tag('tipoEmision', '1')}` +
		`${tag('razonSocial', company.business_name)}` +
		(company.trade_name ? tag('nombreComercial', company.trade_name) : '') +
		`${tag('ruc', company.ruc)}${tag('claveAcceso', inv.access_key)}${tag('codDoc', '01')}` +
		`${tag('estab', inv.establishment)}${tag('ptoEmi', inv.emission_point)}${tag('secuencial', inv.sequential)}` +
		`${tag('dirMatriz', company.address_matriz)}${rimpe}</infoTributaria>`;

	const paymentRows =
		Array.isArray((inv as any).payments) && (inv as any).payments.length > 0
			? (inv as any).payments
			: [{ formaPago: inv.payment_method || '01', total: inv.total }];

	const pagosXml = paymentRows
		.map((p: { formaPago: string; total: number; plazo?: number; unidadTiempo?: string }) => {
			const plazoVal = p.plazo !== undefined && p.plazo !== null ? Number(p.plazo) : 0;
			const plazoTags =
				Number.isFinite(plazoVal) && plazoVal > 0
					? `${tag('plazo', Math.round(plazoVal))}${tag('unidadTiempo', p.unidadTiempo || 'dias')}`
					: '';
			return `<pago>${tag('formaPago', p.formaPago || '01')}${tag('total', money(p.total))}${plazoTags}</pago>`;
		})
		.join('');

	const isFinal = inv.customer_id_type === '07';
	const infoFactura =
		`<infoFactura>${tag('fechaEmision', ddmmyyyy(inv.issue_date))}` +
		`${tag('dirEstablecimiento', inv.branch_address || company.address_matriz)}` +
		(company.special_taxpayer ? tag('contribuyenteEspecial', company.special_taxpayer) : '') +
		`${tag('obligadoContabilidad', company.obligated_accounting ? 'SI' : 'NO')}` +
		`${tag('tipoIdentificacionComprador', inv.customer_id_type)}` +
		`${tag('razonSocialComprador', isFinal ? 'CONSUMIDOR FINAL' : inv.customer_name)}` +
		`${tag('identificacionComprador', isFinal ? '9999999999999' : inv.customer_id_number)}` +
		(inv.customer_address ? tag('direccionComprador', inv.customer_address) : '') +
		`${tag('totalSinImpuestos', money(inv.subtotal))}${tag('totalDescuento', money(inv.discount_total))}` +
		`<totalConImpuestos>${totalImpuestos}</totalConImpuestos>` +
		`${tag('propina', '0.00')}${tag('importeTotal', money(inv.total))}${tag('moneda', 'DOLAR')}` +
		`<pagos>${pagosXml}</pagos></infoFactura>`;

	const detalles = details
		.map((d, i) => {
			const impuestosXml = (d.taxes || [])
				.map(
					(t) =>
						`<impuesto>${tag('codigo', t.sri_tax_code)}${tag('codigoPorcentaje', t.tax_code)}` +
						`${tag('tarifa', Number(t.tax_rate).toFixed(2))}${tag('baseImponible', money(t.tax_base))}` +
						`${tag('valor', money(t.tax_value))}</impuesto>`,
				)
				.join('');
			return (
				`<detalle>${tag('codigoPrincipal', d.code || `ITEM${i + 1}`)}${tag('descripcion', d.description)}` +
				`${tag('cantidad', Number(d.quantity).toFixed(4))}${tag('precioUnitario', Number(d.unit_price).toFixed(4))}` +
				`${tag('descuento', money(d.discount))}${tag('precioTotalSinImpuesto', money(d.subtotal))}` +
				`<impuestos>${impuestosXml}</impuestos></detalle>`
			);
		})
		.join('');

	const extras: string[] = [];
	if (inv.customer_email) extras.push(`<campoAdicional nombre="Email">${esc(inv.customer_email)}</campoAdicional>`);
	if (inv.customer_phone) extras.push(`<campoAdicional nombre="Telefono">${esc(inv.customer_phone)}</campoAdicional>`);
	if (inv.notes) extras.push(`<campoAdicional nombre="Observaciones">${esc(inv.notes)}</campoAdicional>`);
	const infoAdicional = extras.length ? `<infoAdicional>${extras.join('')}</infoAdicional>` : '';

	return (
		`<factura id="comprobante" version="1.1.0">${infoTributaria}${infoFactura}` +
		`<detalles>${detalles}</detalles>${infoAdicional}</factura>`
	);
}

/**
 * Genera el XML de Nota de Crédito (versión 1.1.0) conforme a la ficha técnica del SRI Ecuador.
 */
export function buildCreditNoteXml(cn: CreditNoteOrmEntity, company: CompanyOrmEntity): string {
	if (!company.address_matriz) {
		throw new Error('Completa la dirección de matriz de la empresa (Configuración > Empresas > Datos SRI).');
	}
	if (!/^\d{13}$/.test(company.ruc || '')) {
		throw new Error('El RUC de la empresa debe tener 13 dígitos.');
	}
	if (!cn.access_key || cn.access_key.length !== 49) {
		throw new Error('La nota de crédito no tiene clave de acceso válida.');
	}
	if (!cn.reason || !cn.reason.trim()) {
		throw new Error('El motivo de la nota de crédito es obligatorio según el SRI.');
	}
	if (!cn.modified_document_number) {
		throw new Error('El número del comprobante modificado es obligatorio.');
	}

	const details = cn.details || [];

	// Totales por tarifa de IVA
	const byRate = new Map<number, { base: number; tax: number }>();
	for (const d of details) {
		const rate = Number(d.tax_rate);
		const cur = byRate.get(rate) || { base: 0, tax: 0 };
		cur.base += Number(d.subtotal);
		cur.tax += Number(d.tax_value);
		byRate.set(rate, cur);
	}

	const totalImpuestos = [...byRate.entries()]
		.map(
			([rate, t]) =>
				`<totalImpuesto>${tag('codigo', '2')}${tag('codigoPorcentaje', ivaCode(rate))}` +
				`${tag('baseImponible', money(t.base))}${tag('valor', money(t.tax))}</totalImpuesto>`,
		)
		.join('');

	let rimpe = '';
	if (company.tax_regime === 'RIMPE_EMPRENDEDOR') {
		rimpe = tag('contribuyenteRimpe', 'CONTRIBUYENTE RÉGIMEN RIMPE');
	} else if (company.tax_regime === 'RIMPE_NEGOCIO_POPULAR') {
		rimpe = tag('contribuyenteRimpe', 'CONTRIBUYENTE NEGOCIO POPULAR - RÉGIMEN RIMPE');
	}

	const infoTributaria =
		`<infoTributaria>${tag('ambiente', company.sri_environment || '1')}${tag('tipoEmision', '1')}` +
		`${tag('razonSocial', company.business_name)}` +
		(company.trade_name ? tag('nombreComercial', company.trade_name) : '') +
		`${tag('ruc', company.ruc)}${tag('claveAcceso', cn.access_key)}${tag('codDoc', '04')}` +
		`${tag('estab', cn.establishment)}${tag('ptoEmi', cn.emission_point)}${tag('secuencial', cn.sequential)}` +
		`${tag('dirMatriz', company.address_matriz)}${rimpe}</infoTributaria>`;

	const isFinal = cn.customer_id_type === '07';
	const modDateStr = cn.modified_document_date ? ddmmyyyy(cn.modified_document_date) : ddmmyyyy(cn.issue_date);

	const infoNotaCredito =
		`<infoNotaCredito>${tag('fechaEmision', ddmmyyyy(cn.issue_date))}` +
		`${tag('dirEstablecimiento', cn.branch_address || company.address_matriz)}` +
		`${tag('tipoIdentificacionComprador', cn.customer_id_type)}` +
		`${tag('razonSocialComprador', isFinal ? 'CONSUMIDOR FINAL' : cn.customer_name)}` +
		`${tag('identificacionComprador', isFinal ? '9999999999999' : cn.customer_id_number)}` +
		(company.special_taxpayer ? tag('contribuyenteEspecial', company.special_taxpayer) : '') +
		`${tag('obligadoContabilidad', company.obligated_accounting ? 'SI' : 'NO')}` +
		`${tag('codDocModificado', cn.modified_document_type || '01')}` +
		`${tag('numDocModificado', cn.modified_document_number)}` +
		`${tag('fechaEmisionDocSustento', modDateStr)}` +
		`${tag('totalSinImpuestos', money(cn.subtotal))}` +
		`${tag('valorModificacion', money(cn.total))}` +
		`${tag('moneda', 'DOLAR')}` +
		`<totalConImpuestos>${totalImpuestos}</totalConImpuestos>` +
		`${tag('motivo', cn.reason.slice(0, 300))}</infoNotaCredito>`;

	const detalles = details
		.map(
			(d, i) =>
				`<detalle>${tag('codigoInterno', d.code || `ITEM${i + 1}`)}${tag('descripcion', d.description)}` +
				`${tag('cantidad', Number(d.quantity).toFixed(4))}${tag('precioUnitario', Number(d.unit_price).toFixed(4))}` +
				`${tag('descuento', money(d.discount))}${tag('precioTotalSinImpuesto', money(d.subtotal))}` +
				`<impuestos><impuesto>${tag('codigo', '2')}${tag('codigoPorcentaje', ivaCode(Number(d.tax_rate)))}` +
				`${tag('tarifa', Number(d.tax_rate).toFixed(2))}${tag('baseImponible', money(d.subtotal))}` +
				`${tag('valor', money(d.tax_value))}</impuesto></impuestos></detalle>`,
		)
		.join('');

	const extras: string[] = [];
	if (cn.customer_email) extras.push(`<campoAdicional nombre="Email">${esc(cn.customer_email)}</campoAdicional>`);
	if (cn.customer_phone) extras.push(`<campoAdicional nombre="Telefono">${esc(cn.customer_phone)}</campoAdicional>`);
	if (cn.notes) extras.push(`<campoAdicional nombre="Observaciones">${esc(cn.notes)}</campoAdicional>`);
	const infoAdicional = extras.length ? `<infoAdicional>${extras.join('')}</infoAdicional>` : '';

	return (
		`<notaCredito id="comprobante" version="1.1.0">${infoTributaria}${infoNotaCredito}` +
		`<detalles>${detalles}</detalles>${infoAdicional}</notaCredito>`
	);
}

export interface SriXmlRetentionDetail {
	tax_code: string;
	retention_code: string;
	tax_base: number;
	retention_percentage: number;
	retained_value: number;
}

export interface SriXmlRetention {
	access_key: string;
	establishment: string;
	emission_point: string;
	sequential: string;
	issue_date: string;
	fiscal_period: string;
	branch_address?: string | null;
	subject_id_type: string;
	subject_id_number: string;
	subject_name: string;
	subject_address?: string | null;
	subject_email?: string | null;
	subject_phone?: string | null;
	support_doc_type: string;
	support_doc_number: string;
	support_doc_date: string;
	notes?: string | null;
}

/**
 * Construye el XML del Comprobante de Retención Electrónico (codDoc = '07', versión 1.0.0)
 * según la Ficha Técnica del SRI Ecuador.
 */
export function buildRetentionXml(
	ret: SriXmlRetention,
	details: SriXmlRetentionDetail[],
	company: CompanyOrmEntity,
): string {
	let rimpe = '';
	if (company.tax_regime === 'RIMPE_EMPRENDEDOR') {
		rimpe = tag('contribuyenteRimpe', 'CONTRIBUYENTE RÉGIMEN RIMPE');
	} else if (company.tax_regime === 'RIMPE_NEGOCIO_POPULAR') {
		rimpe = tag('contribuyenteRimpe', 'CONTRIBUYENTE NEGOCIO POPULAR - RÉGIMEN RIMPE');
	}

	const infoTributaria =
		`<infoTributaria>${tag('ambiente', company.sri_environment || '1')}${tag('tipoEmision', '1')}` +
		`${tag('razonSocial', company.business_name)}` +
		(company.trade_name ? tag('nombreComercial', company.trade_name) : '') +
		`${tag('ruc', company.ruc)}${tag('claveAcceso', ret.access_key)}${tag('codDoc', '07')}` +
		`${tag('estab', ret.establishment)}${tag('ptoEmi', ret.emission_point)}${tag('secuencial', ret.sequential)}` +
		`${tag('dirMatriz', company.address_matriz)}${rimpe}</infoTributaria>`;

	const infoCompRetencion =
		`<infoCompRetencion>${tag('fechaEmision', ddmmyyyy(ret.issue_date))}` +
		`${tag('dirEstablecimiento', ret.branch_address || company.address_matriz)}` +
		(company.special_taxpayer ? tag('contribuyenteEspecial', company.special_taxpayer) : '') +
		`${tag('obligadoContabilidad', company.obligated_accounting ? 'SI' : 'NO')}` +
		`${tag('tipoIdentificacionSujetoRetenido', ret.subject_id_type || '04')}` +
		`${tag('razonSocialSujetoRetenido', ret.subject_name)}` +
		`${tag('identificacionSujetoRetenido', ret.subject_id_number)}` +
		`${tag('periodoFiscal', ret.fiscal_period)}</infoCompRetencion>`;

	// El SRI exige numDocSustento como 15 dígitos continuos (ej. 001001000012345)
	const rawDocDigits = String(ret.support_doc_number || '').replace(/\D/g, '');
	const numDocSustento = rawDocDigits.padStart(15, '0').slice(-15);
	const fechaSustento = ddmmyyyy(ret.support_doc_date || ret.issue_date);
	const codDocSustento = (ret.support_doc_type || '01').padStart(2, '0');

	const impuestos = details
		.map(
			(d) =>
				`<impuesto>` +
				`${tag('codigo', d.tax_code)}` +
				`${tag('codigoRetencion', d.retention_code)}` +
				`${tag('baseImponible', money(d.tax_base))}` +
				`${tag('porcentajeRetener', Number(d.retention_percentage).toFixed(2))}` +
				`${tag('valorRetenido', money(d.retained_value))}` +
				`${tag('codDocSustento', codDocSustento)}` +
				`${tag('numDocSustento', numDocSustento)}` +
				`${tag('fechaEmisionDocSustento', fechaSustento)}` +
				`</impuesto>`,
		)
		.join('');

	const extras: string[] = [];
	if (ret.subject_address) extras.push(`<campoAdicional nombre="Direccion">${esc(ret.subject_address)}</campoAdicional>`);
	if (ret.subject_email) extras.push(`<campoAdicional nombre="Email">${esc(ret.subject_email)}</campoAdicional>`);
	if (ret.subject_phone) extras.push(`<campoAdicional nombre="Telefono">${esc(ret.subject_phone)}</campoAdicional>`);
	if (ret.notes) extras.push(`<campoAdicional nombre="Observaciones">${esc(ret.notes)}</campoAdicional>`);
	const infoAdicional = extras.length ? `<infoAdicional>${extras.join('')}</infoAdicional>` : '';

	return (
		`<comprobanteRetencion id="comprobante" version="1.0.0">${infoTributaria}${infoCompRetencion}` +
		`<impuestos>${impuestos}</impuestos>${infoAdicional}</comprobanteRetencion>`
	);
}

export interface SriXmlPurchaseLiquidationDetail {
	code?: string | null;
	description: string;
	quantity: number;
	unit_price: number;
	discount: number;
	tax_rate: number;
	tax_value: number;
	subtotal: number;
}

export interface SriXmlPurchaseLiquidation {
	access_key: string;
	establishment: string;
	emission_point: string;
	sequential: string;
	issue_date: string;
	branch_address?: string | null;
	provider_id_type: string;
	provider_id_number: string;
	provider_name: string;
	provider_address?: string | null;
	provider_email?: string | null;
	provider_phone?: string | null;
	payment_method: string;
	subtotal: number;
	discount_total: number;
	total: number;
	notes?: string | null;
}

/**
 * Construye el XML de Liquidación de Compra de Bienes y Prestación de Servicios (codDoc = '03', versión 1.1.0)
 * según la Ficha Técnica del SRI Ecuador.
 */
export function buildPurchaseLiquidationXml(
	liq: SriXmlPurchaseLiquidation,
	details: SriXmlPurchaseLiquidationDetail[],
	company: CompanyOrmEntity,
): string {
	if (!company.address_matriz) {
		throw new Error('Completa la dirección de matriz de la empresa (Configuración > Empresas > Datos SRI).');
	}
	if (!/^\d{13}$/.test(company.ruc || '')) {
		throw new Error('El RUC de la empresa debe tener 13 dígitos.');
	}
	if (!liq.access_key || liq.access_key.length !== 49) {
		throw new Error('La liquidación de compra no tiene clave de acceso válida.');
	}

	const byRate = new Map<number, { base: number; tax: number }>();
	for (const d of details) {
		const rate = Number(d.tax_rate || 0);
		const cur = byRate.get(rate) || { base: 0, tax: 0 };
		cur.base += Number(d.subtotal || 0);
		cur.tax += Number(d.tax_value || 0);
		byRate.set(rate, cur);
	}

	const totalImpuestos = [...byRate.entries()]
		.map(
			([rate, t]) =>
				`<totalImpuesto>${tag('codigo', '2')}${tag('codigoPorcentaje', ivaCode(rate))}` +
				`${tag('baseImponible', money(t.base))}${tag('valor', money(t.tax))}</totalImpuesto>`,
		)
		.join('');

	let rimpe = '';
	if (company.tax_regime === 'RIMPE_EMPRENDEDOR') {
		rimpe = tag('contribuyenteRimpe', 'CONTRIBUYENTE RÉGIMEN RIMPE');
	} else if (company.tax_regime === 'RIMPE_NEGOCIO_POPULAR') {
		rimpe = tag('contribuyenteRimpe', 'CONTRIBUYENTE NEGOCIO POPULAR - RÉGIMEN RIMPE');
	}

	const infoTributaria =
		`<infoTributaria>${tag('ambiente', company.sri_environment || '1')}${tag('tipoEmision', '1')}` +
		`${tag('razonSocial', company.business_name)}` +
		(company.trade_name ? tag('nombreComercial', company.trade_name) : '') +
		`${tag('ruc', company.ruc)}${tag('claveAcceso', liq.access_key)}${tag('codDoc', '03')}` +
		`${tag('estab', liq.establishment)}${tag('ptoEmi', liq.emission_point)}${tag('secuencial', liq.sequential)}` +
		`${tag('dirMatriz', company.address_matriz)}${rimpe}</infoTributaria>`;

	const infoLiquidacionCompra =
		`<infoLiquidacionCompra>${tag('fechaEmision', ddmmyyyy(liq.issue_date))}` +
		`${tag('dirEstablecimiento', liq.branch_address || company.address_matriz)}` +
		(company.special_taxpayer ? tag('contribuyenteEspecial', company.special_taxpayer) : '') +
		`${tag('obligadoContabilidad', company.obligated_accounting ? 'SI' : 'NO')}` +
		`${tag('tipoIdentificacionProveedor', liq.provider_id_type || '05')}` +
		`${tag('razonSocialProveedor', liq.provider_name)}` +
		`${tag('identificacionProveedor', liq.provider_id_number)}` +
		(liq.provider_address ? tag('direccionProveedor', liq.provider_address) : '') +
		`${tag('totalSinImpuestos', money(liq.subtotal))}${tag('totalDescuento', money(liq.discount_total))}` +
		`<totalConImpuestos>${totalImpuestos}</totalConImpuestos>` +
		`${tag('importeTotal', money(liq.total))}${tag('moneda', 'DOLAR')}` +
		`<pagos><pago>${tag('formaPago', liq.payment_method || '01')}${tag('total', money(liq.total))}</pago></pagos>` +
		`</infoLiquidacionCompra>`;

	const detalles = details
		.map(
			(d, i) =>
				`<detalle>${tag('codigoPrincipal', d.code || `ITEM${i + 1}`)}${tag('descripcion', d.description)}` +
				`${tag('cantidad', Number(d.quantity).toFixed(4))}${tag('precioUnitario', Number(d.unit_price).toFixed(4))}` +
				`${tag('descuento', money(d.discount))}${tag('precioTotalSinImpuesto', money(d.subtotal))}` +
				`<impuestos><impuesto>${tag('codigo', '2')}${tag('codigoPorcentaje', ivaCode(Number(d.tax_rate)))}` +
				`${tag('tarifa', Number(d.tax_rate).toFixed(2))}${tag('baseImponible', money(d.subtotal))}` +
				`${tag('valor', money(d.tax_value))}</impuesto></impuestos></detalle>`,
		)
		.join('');

	const extras: string[] = [];
	if (liq.provider_email) extras.push(`<campoAdicional nombre="Email">${esc(liq.provider_email)}</campoAdicional>`);
	if (liq.provider_phone) extras.push(`<campoAdicional nombre="Telefono">${esc(liq.provider_phone)}</campoAdicional>`);
	if (liq.notes) extras.push(`<campoAdicional nombre="Observaciones">${esc(liq.notes)}</campoAdicional>`);
	const infoAdicional = extras.length ? `<infoAdicional>${extras.join('')}</infoAdicional>` : '';

	return (
		`<liquidacionCompra id="comprobante" version="1.1.0">${infoTributaria}${infoLiquidacionCompra}` +
		`<detalles>${detalles}</detalles>${infoAdicional}</liquidacionCompra>`
	);
}


