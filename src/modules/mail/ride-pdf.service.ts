import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';

export interface RidePdfTaxSummaryItem {
	description: string;
	tax_base: number;
	tax_value: number;
	base_type?: 'MONETARY' | 'UNITS' | string;
}

export interface RidePdfDetailItem {
	code?: string;
	description: string;
	quantity: number;
	unitPrice: number;
	discount?: number;
	subtotal: number;
}

export interface RidePdfInput {
	documentLabel: string;
	documentNumber: string;
	accessKey: string;
	authorizationNumber?: string | null;
	authorizedAt?: Date | string | null;
	environment?: string | null;
	issueDate: Date | string;
	company: {
		business_name: string;
		trade_name?: string | null;
		ruc: string;
		address_matriz?: string | null;
		obligated_accounting?: boolean;
		special_taxpayer?: string | null;
	};
	recipient: {
		name: string;
		idNumber: string;
		address?: string | null;
		email?: string | null;
	};
	details: RidePdfDetailItem[];
	taxes: RidePdfTaxSummaryItem[];
	totalDiscount?: number;
	total: number;
}

@Injectable()
export class RidePdfService {
	async generatePdf(input: RidePdfInput): Promise<Buffer> {
		return new Promise<Buffer>((resolve, reject) => {
			const doc = new PDFDocument({ size: 'A4', margin: 36 });
			const chunks: Buffer[] = [];
			doc.on('data', (chunk: Buffer) => chunks.push(chunk));
			doc.on('end', () => resolve(Buffer.concat(chunks)));
			doc.on('error', (err: Error) => reject(err));

			const money = (n: number) => `$${Number(n || 0).toFixed(2)}`;
			const dateStr = (d: Date | string | null | undefined) => {
				if (!d) return '-';
				const dt = d instanceof Date ? d : new Date(d);
				return isNaN(dt.getTime()) ? String(d) : dt.toISOString().slice(0, 10);
			};

			// Cabecera Emisor y Datos Tributarios
			doc.fontSize(14).font('Helvetica-Bold').text(input.company.business_name);
			if (input.company.trade_name && input.company.trade_name !== input.company.business_name) {
				doc.fontSize(10).font('Helvetica').text(input.company.trade_name);
			}
			doc.fontSize(9).font('Helvetica');
			doc.text(`RUC: ${input.company.ruc}`);
			if (input.company.address_matriz) doc.text(`Dir. Matriz: ${input.company.address_matriz}`);
			doc.text(`Obligado a llevar contabilidad: ${input.company.obligated_accounting ? 'SÍ' : 'NO'}`);
			if (input.company.special_taxpayer) {
				doc.text(`Contribuyente Especial Nro.: ${input.company.special_taxpayer}`);
			}

			doc.moveDown(0.6);
			doc.rect(36, doc.y, 523, 74).stroke('#cbd5e1');
			const boxY = doc.y + 8;
			doc.fontSize(12).font('Helvetica-Bold').text(`${input.documentLabel}  Nro. ${input.documentNumber}`, 46, boxY);
			doc.fontSize(8.5).font('Helvetica');
			doc.text(`NÚMERO DE AUTORIZACIÓN: ${input.authorizationNumber || input.accessKey}`, 46, boxY + 18);
			doc.text(`FECHA AUTORIZACIÓN: ${dateStr(input.authorizedAt)}   |   AMBIENTE: ${input.environment === '2' ? 'PRODUCCIÓN' : 'PRUEBAS'}`, 46, boxY + 32);
			doc.text(`CLAVE DE ACCESO: ${input.accessKey}`, 46, boxY + 46);
			doc.y = boxY + 74;

			// Datos del Comprador / Sujeto
			doc.moveDown(0.5);
			doc.fontSize(9).font('Helvetica-Bold').text('DATOS DEL RECEPTOR');
			doc.font('Helvetica');
			doc.text(`Razón Social / Nombres: ${input.recipient.name}`);
			doc.text(`Identificación: ${input.recipient.idNumber}   |   Fecha Emisión: ${dateStr(input.issueDate)}`);
			if (input.recipient.address) doc.text(`Dirección: ${input.recipient.address}`);
			if (input.recipient.email) doc.text(`Correo: ${input.recipient.email}`);

			// Detalle de ítems
			doc.moveDown(0.8);
			doc.fontSize(9).font('Helvetica-Bold').text('DETALLE');
			doc.moveDown(0.3);

			const colX = { code: 36, desc: 100, qty: 330, price: 385, disc: 445, sub: 500 };
			const headerY = doc.y;
			doc.fontSize(8).font('Helvetica-Bold');
			doc.text('Código', colX.code, headerY, { width: 60 });
			doc.text('Descripción', colX.desc, headerY, { width: 225 });
			doc.text('Cant.', colX.qty, headerY, { width: 50, align: 'right' });
			doc.text('P. Unit', colX.price, headerY, { width: 55, align: 'right' });
			doc.text('Desc.', colX.disc, headerY, { width: 50, align: 'right' });
			doc.text('Subtotal', colX.sub, headerY, { width: 58, align: 'right' });
			doc.moveTo(36, headerY + 12).lineTo(559, headerY + 12).stroke('#94a3b8');
			doc.y = headerY + 16;

			doc.font('Helvetica').fontSize(8);
			for (const item of input.details) {
				if (doc.y > 720) doc.addPage();
				const rowY = doc.y;
				doc.text(item.code || '-', colX.code, rowY, { width: 60 });
				doc.text(item.description, colX.desc, rowY, { width: 225 });
				doc.text(Number(item.quantity || 0).toFixed(2), colX.qty, rowY, { width: 50, align: 'right' });
				doc.text(money(item.unitPrice), colX.price, rowY, { width: 55, align: 'right' });
				doc.text(money(item.discount || 0), colX.disc, rowY, { width: 50, align: 'right' });
				doc.text(money(item.subtotal), colX.sub, rowY, { width: 58, align: 'right' });
				doc.moveDown(0.4);
			}

			// Totales e Impuestos (leídos desde tab_invoice_tax / resumen del comprobante)
			doc.moveDown(0.8);
			doc.moveTo(330, doc.y).lineTo(559, doc.y).stroke('#94a3b8');
			doc.moveDown(0.4);
			for (const tax of input.taxes) {
				const baseText =
					tax.base_type === 'UNITS'
						? `${Number(tax.tax_base || 0).toFixed(2)} u.`
						: money(tax.tax_base);
				const y = doc.y;
				doc.font('Helvetica').fontSize(8.5);
				doc.text(`${tax.description} (Base ${baseText}):`, 330, y, { width: 165, align: 'right' });
				doc.text(money(tax.tax_value), 500, y, { width: 58, align: 'right' });
				doc.moveDown(0.3);
			}
			if (input.totalDiscount && input.totalDiscount > 0) {
				const y = doc.y;
				doc.text('DESCUENTO TOTAL:', 330, y, { width: 165, align: 'right' });
				doc.text(money(input.totalDiscount), 500, y, { width: 58, align: 'right' });
				doc.moveDown(0.3);
			}
			const totalY = doc.y + 2;
			doc.font('Helvetica-Bold').fontSize(10);
			doc.text('VALOR TOTAL:', 330, totalY, { width: 165, align: 'right' });
			doc.text(money(input.total), 500, totalY, { width: 58, align: 'right' });

			doc.end();
		});
	}
}
