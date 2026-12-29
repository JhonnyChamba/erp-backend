import { BadRequestException } from '@nestjs/common';
import * as path from 'path';
import { CompanyFiscalData, CompanySecretsInput } from '../domain/entities/company.entity';

const MAX_P12_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB

const FISCAL_KEYS: (keyof CompanyFiscalData)[] = [
	'address_matriz', 'phone', 'email', 'obligated_accounting', 'special_taxpayer', 'retention_agent', 'tax_regime',
	'sri_environment', 'auto_send_sri', 'auto_send_email', 'default_establishment', 'default_emission_point', 'cert_file_name', 'cert_expires_at',
	'smtp_host', 'smtp_port', 'smtp_secure', 'smtp_user', 'smtp_from_name', 'smtp_from_email',
];

function sanitizeCertFileName(rawName: unknown): string | undefined {
	if (!rawName) return undefined;
	const name = String(rawName).trim();
	if (!name) return undefined;
	if (name.includes('..') || name.includes('/') || name.includes('\\')) {
		throw new BadRequestException('El nombre del archivo de certificado no debe contener rutas relativas.');
	}
	const ext = path.extname(name).toLowerCase();
	if (ext !== '.p12' && ext !== '.pfx') {
		throw new BadRequestException('El certificado de firma electrónica debe tener extensión .p12 o .pfx.');
	}
	return path.basename(name);
}

function validateP12Base64(rawBase64: string): string {
	const cleaned = rawBase64.replace(/^data:.*?;base64,/, '').replace(/\s+/g, '');
	if (!cleaned || !/^[A-Za-z0-9+/=]+$/.test(cleaned)) {
		throw new BadRequestException('El certificado .p12 no tiene un formato base64 válido.');
	}
	const buf = Buffer.from(cleaned, 'base64');
	if (buf.length === 0 || buf.length > MAX_P12_SIZE_BYTES) {
		throw new BadRequestException('El certificado .p12 excede el tamaño máximo permitido (2 MB).');
	}
	// Todo archivo PKCS#12 ASN.1 DER inicia con el tag SEQUENCE (0x30)
	if (buf[0] !== 0x30) {
		throw new BadRequestException('El archivo cargado no corresponde a un certificado PKCS#12 (.p12) válido.');
	}
	return cleaned;
}

// Separa datos públicos (fiscal) de secretos (p12, claves) a partir del DTO
export function splitCompanyExtra(dto: any): { fiscal: CompanyFiscalData; secrets: CompanySecretsInput } {
	const fiscal: any = {};
	for (const k of FISCAL_KEYS) {
		if (dto[k] !== undefined) fiscal[k] = dto[k];
	}
	if (fiscal.cert_file_name !== undefined) {
		fiscal.cert_file_name = sanitizeCertFileName(fiscal.cert_file_name);
	}
	const secrets: CompanySecretsInput = {};
	if (dto.cert_p12_base64) secrets.cert_p12_base64 = validateP12Base64(String(dto.cert_p12_base64));
	if (dto.cert_password) secrets.cert_password = dto.cert_password;
	if (dto.smtp_password) secrets.smtp_password = dto.smtp_password;
	if (dto.remove_certificate) secrets.remove_certificate = true;
	return { fiscal, secrets };
}
