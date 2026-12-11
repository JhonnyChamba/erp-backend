import { randomInt } from 'crypto';

export type SriDocumentType = '01' | '03' | '04' | '07';

export interface SriAccessKeyParams {
	issueDate: string; // YYYY-MM-DD
	docType: SriDocumentType;
	ruc: string;
	establishment: string;
	emissionPoint: string;
	sequential: string;
	environment?: string; // '1' Pruebas | '2' Producción
	numericCode?: string; // 8 dígitos (inyectable para pruebas deterministas)
	rucPadMode?: 'end' | 'start';
}

/**
 * Calcula el dígito verificador Módulo 11 (pesos 2..7 de derecha a izquierda)
 * según la ficha técnica de comprobantes electrónicos del SRI Ecuador.
 */
export function computeMod11CheckDigit(raw48: string): string {
	let factor = 2;
	let sum = 0;
	for (let i = raw48.length - 1; i >= 0; i--) {
		sum += parseInt(raw48[i], 10) * factor;
		factor = factor === 7 ? 2 : factor + 1;
	}
	const mod11 = 11 - (sum % 11);
	if (mod11 === 11) return '0';
	if (mod11 === 10) return '1';
	return String(mod11);
}

/**
 * Genera la clave de acceso SRI Ecuador de 49 dígitos:
 * FechaEmision(8 DDMMYYYY) + TipoComprobante(2) + RUC(13) + TipoAmbiente(1) +
 * Serie(6) + Secuencial(9) + CodigoNumerico(8) + TipoEmision(1) + DigitoVerificador(1).
 */
export function generateSriAccessKey(params: SriAccessKeyParams): string {
	const cleanDate = params.issueDate.replace(/-/g, '');
	const parts = cleanDate.match(/^(\d{4})(\d{2})(\d{2})$/);
	const ddmmyyyy = parts ? `${parts[3]}${parts[2]}${parts[1]}` : cleanDate;

	const rawRuc = params.ruc || '';
	const paddedRuc =
		params.rucPadMode === 'start'
			? rawRuc.padStart(13, '0').slice(-13)
			: rawRuc.padEnd(13, '0').slice(0, 13);

	const environment = params.environment || '1';
	const serie = `${params.establishment.padStart(3, '0')}${params.emissionPoint.padStart(3, '0')}`;
	const seq = params.sequential.padStart(9, '0');
	const numericCode =
		params.numericCode !== undefined
			? params.numericCode.padStart(8, '0').slice(0, 8)
			: String(randomInt(0, 100_000_000)).padStart(8, '0');
	const emissionType = '1';

	const raw48 = `${ddmmyyyy}${params.docType}${paddedRuc}${environment}${serie}${seq}${numericCode}${emissionType}`;
	const verifier = computeMod11CheckDigit(raw48);
	return `${raw48}${verifier}`;
}
