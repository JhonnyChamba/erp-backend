import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CompanyOrmEntity } from 'src/modules/company/infrastructure/persistence/company.orm-entity';
import { decryptSecret } from 'src/common/crypto/secret-crypto';
import { loadP12, signXadesBes } from './sri-signer';
import {
	isAlreadyRegisteredAccessKeyError,
	sriAuthorization,
	SriAuthorizationResult,
	SriCommunicationError,
	SriEnvironment,
	sriReception,
	SriReceptionResult,
} from './sri-client';

@Injectable()
export class SriDocumentFlowService {
	constructor(
		@InjectRepository(CompanyOrmEntity)
		private readonly companyRepo: Repository<CompanyOrmEntity>,
	) {}

	async getSriEnvironment(companyId: number): Promise<SriEnvironment> {
		const company = await this.companyRepo.findOne({
			where: { id: companyId },
			select: ['id', 'sri_environment'],
		});
		if (!company) throw new NotFoundException('Empresa no encontrada.');
		return company.sri_environment === '2' ? '2' : '1';
	}

	async signXmlWithCompanyCert(
		companyId: number,
		buildXml: (company: CompanyOrmEntity) => string,
		signErrorFallback: string,
	): Promise<string> {
		const company = await this.companyRepo
			.createQueryBuilder('c')
			.addSelect(['c.cert_p12_base64', 'c.cert_password_enc'])
			.where('c.id = :companyId', { companyId })
			.getOne();
		if (!company) throw new NotFoundException('Empresa no encontrada.');
		if (!company.cert_p12_base64 || !company.cert_password_enc) {
			throw new BadRequestException(
				'La empresa no tiene firma electrónica. Cárgala en Configuración > Empresas > Firma electrónica.',
			);
		}
		if (company.cert_expires_at) {
			const exp = new Date(`${String(company.cert_expires_at).slice(0, 10)}T23:59:59Z`);
			if (!isNaN(exp.getTime()) && exp.getTime() < Date.now()) {
				throw new BadRequestException(
					`La firma electrónica caducó el ${String(company.cert_expires_at).slice(0, 10)}. Renueva el certificado .p12 en Configuración > Empresas.`,
				);
			}
		}

		try {
			const xml = buildXml(company);
			const loaded = loadP12(company.cert_p12_base64, decryptSecret(company.cert_password_enc));
			if (loaded.notAfter.getTime() < Date.now()) {
				throw new Error(
					`La firma electrónica caducó el ${loaded.notAfter.toISOString().slice(0, 10)}. Renueva el certificado .p12 en Configuración > Empresas.`,
				);
			}
			return signXadesBes(xml, loaded);
		} catch (e: any) {
			throw new BadRequestException(e?.message || signErrorFallback);
		}
	}

	async sendReception(
		signedXml: string,
		environment: SriEnvironment,
		receptionErrorFallback: string,
	): Promise<SriReceptionResult> {
		try {
			return await sriReception(signedXml, environment);
		} catch (e: any) {
			if (e instanceof SriCommunicationError) {
				throw e;
			}
			throw new BadRequestException(e?.message || receptionErrorFallback);
		}
	}

	async queryAuthorization(
		accessKey: string,
		environment: SriEnvironment,
		authErrorFallback: string,
	): Promise<SriAuthorizationResult> {
		try {
			return await sriAuthorization(accessKey, environment);
		} catch (e: any) {
			if (e instanceof SriCommunicationError) {
				throw e;
			}
			throw new BadRequestException(e?.message || authErrorFallback);
		}
	}

	isAccessKeyAlreadyRegistered(reception: SriReceptionResult): boolean {
		return isAlreadyRegisteredAccessKeyError(reception.mensajes || []);
	}
}
