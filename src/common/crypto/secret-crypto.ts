import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';

const isProductionEnv = () => process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);

const deriveKey = (secret: string): Buffer => createHash('sha256').update(secret).digest();

/**
 * Valida al arranque que SECRETS_KEY esté configurada en producción.
 */
export function assertSecretsKeyConfigured(): void {
	if (isProductionEnv() && !process.env.SECRETS_KEY) {
		throw new Error('Falta la variable de entorno SECRETS_KEY en producción para cifrar y descifrar los secretos.');
	}
}

// Cifrado AES-256-GCM para secretos guardados en BD (clave de .p12, clave SMTP)
const getPrimaryKey = (): Buffer => {
	const secret = process.env.SECRETS_KEY || (!isProductionEnv() ? process.env.JWT_SECRET : undefined);
	if (!secret) {
		throw new Error('Falta SECRETS_KEY para cifrar/descifrar los secretos guardados.');
	}
	return deriveKey(secret);
};

const decryptWithKey = (iv: string, tag: string, data: string, key: Buffer): string => {
	const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
	decipher.setAuthTag(Buffer.from(tag, 'base64'));
	return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
};

export function encryptSecret(plain: string): string {
	const iv = randomBytes(12);
	const cipher = createCipheriv('aes-256-gcm', getPrimaryKey(), iv);
	const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
	return [iv.toString('base64'), cipher.getAuthTag().toString('base64'), enc.toString('base64')].join('.');
}

export function decryptSecret(payload: string): string {
	const [iv, tag, data] = payload.split('.');
	try {
		return decryptWithKey(iv, tag, data, getPrimaryKey());
	} catch (primaryErr) {
		// Fallback de solo lectura para secretos antiguos cifrados con JWT_SECRET antes de migrar a SECRETS_KEY
		const legacySecret = process.env.JWT_SECRET;
		if (legacySecret && legacySecret !== process.env.SECRETS_KEY) {
			return decryptWithKey(iv, tag, data, deriveKey(legacySecret));
		}
		throw primaryErr;
	}
}
