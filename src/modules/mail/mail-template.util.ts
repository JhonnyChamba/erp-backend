export function escapeHtml(raw: unknown): string {
	const str = String(raw ?? '');
	return str
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

export interface VoucherEmailTemplateParams {
	companyName: string;
	logoUrl?: string | null;
	documentLabel: string;
	documentNumber: string;
	totalFormatted: string;
	buyerName?: string | null;
	accessKey?: string | null;
}

export function buildVoucherEmailHtml(params: VoucherEmailTemplateParams): string {
	const companyName = escapeHtml(params.companyName);
	const documentLabel = escapeHtml(params.documentLabel);
	const documentNumber = escapeHtml(params.documentNumber);
	const totalFormatted = escapeHtml(params.totalFormatted);
	const buyerName = escapeHtml(params.buyerName || 'Estimado/a cliente');
	const accessKey = params.accessKey ? escapeHtml(params.accessKey) : '';

	const safeLogoUrl =
		params.logoUrl && /^https?:\/\//i.test(String(params.logoUrl).trim())
			? escapeHtml(String(params.logoUrl).trim())
			: '';

	const logoBlock = safeLogoUrl
		? `<div style="margin-bottom:16px;"><img src="${safeLogoUrl}" alt="${companyName}" style="max-height:56px;max-width:220px;object-fit:contain;" /></div>`
		: '';

	const accessKeyBlock = accessKey
		? `<p style="margin:8px 0 0;font-size:12px;color:#475569;word-break:break-all;"><strong>Clave de acceso:</strong> ${accessKey}</p>`
		: '';

	return `<!DOCTYPE html>
<html lang="es">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:24px;background-color:#f6f9fc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:28px;">
    ${logoBlock}
    <h2 style="margin:0 0 8px;font-size:18px;color:#0f172a;">${companyName}</h2>
    <p style="margin:0 0 16px;font-size:14px;color:#334155;">Hola, <strong>${buyerName}</strong>.</p>
    <p style="margin:0 0 16px;font-size:14px;color:#334155;">
      Adjuntamos su comprobante electrónico autorizado ante el SRI en formato <strong>PDF (RIDE)</strong> y <strong>XML</strong>.
    </p>
    <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:16px;margin-bottom:16px;">
      <p style="margin:0 0 6px;font-size:13px;color:#475569;"><strong>Documento:</strong> ${documentLabel} ${documentNumber}</p>
      <p style="margin:0;font-size:15px;color:#0f172a;"><strong>Valor total:</strong> ${totalFormatted}</p>
      ${accessKeyBlock}
    </div>
    <p style="margin:0;font-size:12px;color:#64748b;">Este es un mensaje automático generado por ${companyName}.</p>
  </div>
</body>
</html>`;
}

export interface PasswordResetEmailTemplateParams {
	fullName?: string | null;
	resetUrl: string;
	expiresMinutes: number;
}

export function buildPasswordResetEmailHtml(params: PasswordResetEmailTemplateParams): string {
	const fullName = escapeHtml(params.fullName || 'Usuario');
	const safeResetUrl = escapeHtml(params.resetUrl);
	const expiresMinutes = escapeHtml(params.expiresMinutes);

	return `<!DOCTYPE html>
<html lang="es">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:24px;background-color:#f6f9fc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:28px;">
    <h2 style="margin:0 0 8px;font-size:18px;color:#0f172a;">Deskounta ERP</h2>
    <p style="margin:0 0 16px;font-size:14px;color:#334155;">Hola, <strong>${fullName}</strong>.</p>
    <p style="margin:0 0 16px;font-size:14px;color:#334155;">
      Recibimos una solicitud para restablecer tu contraseña. Haz clic en el siguiente botón para continuar:
    </p>
    <div style="margin:24px 0;text-align:center;">
      <a href="${safeResetUrl}" style="display:inline-block;background-color:#2563eb;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 24px;border-radius:8px;">
        Restablecer contraseña
      </a>
    </div>
    <p style="margin:0 0 8px;font-size:12px;color:#475569;">
      Este enlace caduca en <strong>${expiresMinutes} minutos</strong> y solo puede utilizarse una vez.
    </p>
    <p style="margin:0;font-size:12px;color:#64748b;">
      Si no solicitaste este cambio, puedes ignorar este mensaje. Tu contraseña actual seguirá funcionando.
    </p>
  </div>
</body>
</html>`;
}
