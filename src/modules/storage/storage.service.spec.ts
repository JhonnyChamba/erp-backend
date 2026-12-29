import { BadRequestException } from '@nestjs/common';
import { StorageService } from './storage.service';

describe('StorageService', () => {
	const originalUrl = process.env.SUPABASE_URL;
	const originalKey = process.env.SUPABASE_KEY;

	afterEach(() => {
		if (originalUrl === undefined) delete process.env.SUPABASE_URL;
		else process.env.SUPABASE_URL = originalUrl;
		if (originalKey === undefined) delete process.env.SUPABASE_KEY;
		else process.env.SUPABASE_KEY = originalKey;
	});

	it('lanza error claro si SUPABASE_KEY está definida pero falta SUPABASE_URL', async () => {
		delete process.env.SUPABASE_URL;
		process.env.SUPABASE_KEY = 'dummy-key';

		const service = new StorageService({} as any, {} as any, {} as any);
		const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);

		await expect(
			service.uploadRaw(
				{
					mimetype: 'image/png',
					originalname: 'test.png',
					size: pngMagic.length,
					buffer: pngMagic,
				},
				'company/1.png',
			),
		).rejects.toThrow(BadRequestException);
	});
});
