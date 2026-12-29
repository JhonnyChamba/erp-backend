import {
	isValidEmailFormat,
	validarCedulaEcuador,
	validarRucEcuador,
	validateSriBuyerIdentification,
} from './ecuador-id.util';

describe('ecuador-id.util', () => {
	describe('validarCedulaEcuador', () => {
		it('acepta una cédula ecuatoriana válida (módulo 10)', () => {
			expect(validarCedulaEcuador('1710034065')).toBe(true);
		});

		it('rechaza cédula con dígito verificador incorrecto o longitud inválida', () => {
			expect(validarCedulaEcuador('1710034066')).toBe(false);
			expect(validarCedulaEcuador('171003406')).toBe(false);
			expect(validarCedulaEcuador('9910034065')).toBe(false);
		});
	});

	describe('validarRucEcuador', () => {
		it('acepta RUC persona natural, sociedad privada (9) y sociedad pública (6)', () => {
			expect(validarRucEcuador('1710034065001')).toBe(true);
			expect(validarRucEcuador('1790016919001')).toBe(true); // sociedad privada
			expect(validarRucEcuador('1760001550001')).toBe(true); // sociedad pública
		});

		it('rechaza RUC inválido o con establecimiento 000', () => {
			expect(validarRucEcuador('1710034065000')).toBe(false);
			expect(validarRucEcuador('1790016918001')).toBe(false);
			expect(validarRucEcuador('1760001550000')).toBe(false);
		});
	});

	describe('validateSriBuyerIdentification', () => {
		it('valida tipo 04, 05, 06, 07 y 08 correctamente', () => {
			expect(validateSriBuyerIdentification('04', '1790016919001').valid).toBe(true);
			expect(validateSriBuyerIdentification('05', '1710034065').valid).toBe(true);
			expect(validateSriBuyerIdentification('06', 'AB123456').valid).toBe(true);
			expect(validateSriBuyerIdentification('07', '9999999999999').valid).toBe(true);
			expect(validateSriBuyerIdentification('08', 'EXT-998877').valid).toBe(true);
		});

		it('rechaza consumidor final con identificación distinta o tipo desconocido', () => {
			expect(validateSriBuyerIdentification('07', '1710034065').valid).toBe(false);
			expect(validateSriBuyerIdentification('99', '1234567890').valid).toBe(false);
		});
	});

	describe('isValidEmailFormat', () => {
		it('valida correos bien formados y rechaza inválidos', () => {
			expect(isValidEmailFormat('cliente@empresa.com')).toBe(true);
			expect(isValidEmailFormat('invalido@')).toBe(false);
			expect(isValidEmailFormat('sin-arroba.com')).toBe(false);
		});
	});
});
