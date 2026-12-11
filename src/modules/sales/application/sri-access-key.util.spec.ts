import { computeMod11CheckDigit, generateSriAccessKey } from './sri-access-key.util';

/**
 * Copia exacta de la lógica anterior de `InvoiceService.generateSRIAccessKey`
 * (con `numericCode` parametrizado) para demostrar equivalencia 1:1.
 */
function legacyInvoiceAccessKey(
	issueDate: string,
	ruc: string,
	establishment: string,
	emissionPoint: string,
	sequential: string,
	environment: string,
	numericCode: string,
): string {
	const cleanDate = issueDate.replace(/-/g, '');
	const parts = cleanDate.match(/^(\d{4})(\d{2})(\d{2})$/);
	const ddmmyyyy = parts ? `${parts[3]}${parts[2]}${parts[1]}` : cleanDate;

	const docType = '01';
	const paddedRuc = ruc.padEnd(13, '0').slice(0, 13);
	const serie = `${establishment.padStart(3, '0')}${emissionPoint.padStart(3, '0')}`;
	const seq = sequential.padStart(9, '0');
	const emissionType = '1';

	const raw48 = `${ddmmyyyy}${docType}${paddedRuc}${environment}${serie}${seq}${numericCode}${emissionType}`;

	let factor = 2;
	let sum = 0;
	for (let i = raw48.length - 1; i >= 0; i--) {
		sum += parseInt(raw48[i], 10) * factor;
		factor = factor === 7 ? 2 : factor + 1;
	}
	const mod11 = 11 - (sum % 11);
	let verifier = String(mod11);
	if (mod11 === 11) verifier = '0';
	else if (mod11 === 10) verifier = '1';

	return `${raw48}${verifier}`;
}

describe('sri-access-key.util', () => {
	it('generates a 49-digit key with DDMMYYYY date and hand-verified check digit', () => {
		// Caso calculado a mano:
		// Fecha: 2026-12-11 -> 11122026
		// Tipo: 01 | RUC: 1790012345001 | Ambiente: 1 | Serie: 001002 | Secuencial: 000000123 | CodNum: 12345678 | TipoEmision: 1
		// raw48 = "111220260117900123450011001002000000123123456781"
		// Verificación manual Módulo 11 (pesos 2,3,4,5,6,7 desde la derecha):
		// Suma ponderada = 512 -> 512 % 11 = 6 -> 11 - 6 = 5 -> dígito verificador = '5'
		const key = generateSriAccessKey({
			issueDate: '2026-12-11',
			docType: '01',
			ruc: '1790012345001',
			establishment: '1',
			emissionPoint: '2',
			sequential: '123',
			environment: '1',
			numericCode: '12345678',
		});

		expect(key).toHaveLength(49);
		expect(key.slice(0, 8)).toBe('11122026');
		expect(key).toBe('1112202601179001234500110010020000001231234567815');
	});

	it('handles Module 11 edge cases when 11 - (sum % 11) equals 10 ("1") and 11 ("0")', () => {
		// Todos ceros -> sum = 0 -> 11 - 0 = 11 -> '0'
		const zero48 = '0'.repeat(48);
		expect(computeMod11CheckDigit(zero48)).toBe('0');

		// Último dígito 1 (peso 2) -> sum = 2 -> 11 - 2 = 9 -> '9'
		// Penúltimo dígito 1 (peso 3) -> sum = 3 -> 11 - 3 = 8; sum = 1 -> 11 - 1 = 10 -> '1'
		// Dígito 47 = 3 (peso 3 -> 9) + dígito 48 = 1 (peso 2 -> 2) => sum = 11 -> 11 - 0 = 11 -> '0'
		const modZero48 = '0'.repeat(46) + '31';
		expect(computeMod11CheckDigit(modZero48)).toBe('0');

		// sum = 12 -> 12 % 11 = 1 -> 11 - 1 = 10 -> '1'
		// Dígito 47 = 2 (peso 3 -> 6) + dígito 48 = 3 (peso 2 -> 6) => sum = 12 -> 10 -> '1'
		const modTen48 = '0'.repeat(46) + '23';
		expect(computeMod11CheckDigit(modTen48)).toBe('1');
	});

	it('produces identical keys to legacy InvoiceService.generateSRIAccessKey across distinct inputs', () => {
		const cases = [
			{
				issueDate: '2026-01-05',
				ruc: '1790012345001',
				establishment: '001',
				emissionPoint: '001',
				sequential: '000000001',
				environment: '1',
				numericCode: '00000042',
			},
			{
				issueDate: '2026-08-29',
				ruc: '0991234567001',
				establishment: '2',
				emissionPoint: '10',
				sequential: '4589',
				environment: '2',
				numericCode: '87654321',
			},
			{
				issueDate: '2026-12-31',
				ruc: '1725620247001',
				establishment: '003',
				emissionPoint: '004',
				sequential: '000123456',
				environment: '1',
				numericCode: '99999999',
			},
		];

		for (const c of cases) {
			const legacy = legacyInvoiceAccessKey(
				c.issueDate,
				c.ruc,
				c.establishment,
				c.emissionPoint,
				c.sequential,
				c.environment,
				c.numericCode,
			);
			const next = generateSriAccessKey({
				issueDate: c.issueDate,
				docType: '01',
				ruc: c.ruc,
				establishment: c.establishment,
				emissionPoint: c.emissionPoint,
				sequential: c.sequential,
				environment: c.environment,
				numericCode: c.numericCode,
			});
			expect(next).toBe(legacy);
		}
	});
});
