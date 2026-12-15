import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';
import helmet from 'helmet';
import { json, urlencoded } from 'express';
import { assertSecretsKeyConfigured } from './common/crypto/secret-crypto';

let cachedServer: any;

function assertProductionSecurityConfig(): string[] {
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  const envOrigins = (process.env.FRONTEND_URL || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (isProd) {
    if (envOrigins.length === 0 || envOrigins.some((o) => o === '*' || o.includes('*'))) {
      throw new Error(
        'Configuración insegura: en producción debes definir FRONTEND_URL con orígenes exactos (sin comodines *).',
      );
    }
    const throttleLimit = Number(process.env.THROTTLE_LIMIT ?? 120);
    const throttleTtl = Number(process.env.THROTTLE_TTL_MS ?? 60000);
    if (!Number.isFinite(throttleLimit) || throttleLimit <= 0 || !Number.isFinite(throttleTtl) || throttleTtl <= 0) {
      throw new Error(
        'Configuración insegura: THROTTLE_LIMIT y THROTTLE_TTL_MS deben ser mayores a 0 en producción.',
      );
    }
  }

  return envOrigins;
}

async function createApp() {
  assertSecretsKeyConfigured();
  const envOrigins = assertProductionSecurityConfig();
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);

  const app = await NestFactory.create(AppModule, { abortOnError: false });

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  const bodyLimit = process.env.BODY_LIMIT || '5mb';
  app.use(json({ limit: bodyLimit }));
  app.use(urlencoded({ extended: true, limit: bodyLimit }));

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  const devOrigins = isProd
    ? []
    : ['http://localhost:5173', 'http://localhost:3000'];

  app.enableCors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (devOrigins.includes(origin) || envOrigins.includes(origin)) {
        return callback(null, true);
      }
      // Origen no permitido: la respuesta sale sin cabeceras CORS y el navegador la bloquea.
      return callback(null, false);
    },
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    allowedHeaders: 'Content-Type,Authorization,x-company-id,Accept,Origin,X-Requested-With',
    credentials: true,
  });

  return app;
}

async function bootstrap() {
  const app = await createApp();
  const port = process.env.PORT || 3000;
  await app.listen(port);
}

// Ejecución tradicional en local (no se ejecuta como proceso fijo en Vercel Serverless)
if (!process.env.VERCEL) {
  bootstrap();
}

// Handler exportado para Vercel Serverless Functions
export default async function handler(req: any, res: any) {
  try {
    if (!cachedServer) {
      const app = await createApp();
      await app.init();
      cachedServer = app.getHttpAdapter().getInstance();
    }
    return cachedServer(req, res);
  } catch (error: any) {
    console.error('Error initializing NestJS server:', error);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(
      JSON.stringify({
        statusCode: 500,
        message: 'Error al conectar o iniciar NestJS en Vercel',
        error: error?.message || String(error),
        hasDatabaseUrl: Boolean(process.env.DATABASE_URL),
      }),
    );
  }
}
