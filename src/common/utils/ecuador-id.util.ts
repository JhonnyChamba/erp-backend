export const SRI_IDENTIFICATION_TYPES = ['04', '05', '06', '07', '08'] as const;
export const SRI_PAYMENT_METHODS = ['01', '15', '16', '17', '18', '19', '20', '21'] as const;
export const CONSUMIDOR_FINAL_MAX_TOTAL = 50;

export function validarCedulaEcuador(cedula: string): boolean {
	const value = (cedula || '').trim();
	if (!/^\d{10}$/.test(value)) return false;

	const prov = parseInt(value.substring(0, 2), 10);
	if (!((prov >= 1 && prov <= 24) || prov === 30)) return false;
	if (parseInt(value.charAt(2), 10) >= 6) return false;

	const coef = [2, 1, 2, 1, 2, 1, 2, 1, 2];
	let sum = 0;
	for (let i = 0; i < 9; i++) {
		let p = parseInt(value.charAt(i), 10) * coef[i];
		if (p >= 10) p -= 9;
		sum += p;
	}
	const digitoVerificador = sum % 10 === 0 ? 0 : 10 - (sum % 10);
	return digitoVerificador === parseInt(value.charAt(9), 10);
}

export function validarRucEcuador(ruc: string): boolean {
	const value = (ruc || '').trim();
	if (!/^\d{13}$/.test(value)) return false;

	const prov = parseInt(value.substring(0, 2), 10);
	if (!((prov >= 1 && prov <= 24) || prov === 30)) return false;

	const tercerDigito = parseInt(value.charAt(2), 10);

	// Persona natural (módulo 10 + establecimiento != 000)
	if (tercerDigito < 6) {
		return value.substring(10) !== '000' && validarCedulaEcuador(value.substring(0, 10));
	}

	// Sociedad privada / extranjeros no residentes (módulo 11, tercer dígito 9)
	if (tercerDigito === 9) {
		if (value.substring(10) === '000') return false;
		const coef = [4, 3, 2, 7, 6, 5, 4, 3, 2];
		let sum = 0;
		for (let i = 0; i < 9; i++) {
			sum += parseInt(value.charAt(i), 10) * coef[i];
		}
		const mod = sum % 11;
		const digitoVerificador = mod === 0 ? 0 : 11 - mod;
		return digitoVerificador === parseInt(value.charAt(9), 10);
	}

	// Sociedad pública (módulo 11, tercer dígito 6)
	if (tercerDigito === 6) {
		if (value.substring(9) === '0000') return false;
		const coef = [3, 2, 7, 6, 5, 4, 3, 2];
		let sum = 0;
		for (let i = 0; i < 8; i++) {
			sum += parseInt(value.charAt(i), 10) * coef[i];
		}
		const mod = sum % 11;
		const digitoVerificador = mod === 0 ? 0 : 11 - mod;
		return digitoVerificador === parseInt(value.charAt(8), 10);
	}

	return false;
}

export function validateSriBuyerIdentification(
	idType: string,
	idNumber: string,
): { valid: boolean; normalized: string; message?: string } {
	const type = (idType || '').trim();
	const number = (idNumber || '').trim();

	switch (type) {
		case '04':
			return validarRucEcuador(number)
				? { valid: true, normalized: number }
				: { valid: false, normalized: number, message: 'El RUC del comprador no es válido según el módulo 10/11 del SRI.' };
		case '05':
			return validarCedulaEcuador(number)
				? { valid: true, normalized: number }
				: { valid: false, normalized: number, message: 'La cédula del comprador no es válida.' };
		case '06':
			return /^[A-Za-z0-9-]{3,20}$/.test(number)
				? { valid: true, normalized: number.toUpperCase() }
				: {
						valid: false,
						normalized: number,
						message: 'El pasaporte del comprador debe tener entre 3 y 20 caracteres alfanuméricos.',
					};
		case '07':
			return number === '9999999999999'
				? { valid: true, normalized: number }
				: {
						valid: false,
						normalized: number,
						message: 'Para Consumidor Final (07), la identificación debe ser 9999999999999.',
					};
		case '08':
			return number.length >= 3 && number.length <= 20
				? { valid: true, normalized: number }
				: {
						valid: false,
						normalized: number,
						message: 'La identificación del exterior (08) debe tener entre 3 y 20 caracteres.',
					};
		default:
			return {
				valid: false,
				normalized: number,
				message:
					'Tipo de identificación del comprador inválido. Use 04 (RUC), 05 (Cédula), 06 (Pasaporte), 07 (Consumidor Final) o 08 (Exterior).',
			};
	}
}

export function isValidEmailFormat(email: string): boolean {
	return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((email || '').trim());
}
