import { PermissionsTemplatesModule } from './modules/permissions-templates/permissions-templates.module';
import { RolesTemplatesModule } from './modules/roles-templates/roles-templates.module';
import { BranchCompanyModule } from './modules/branch-company/branch-company.module';
import { UserCompanyModule } from './modules/user-company/user-company.module';
import { subModulesModule } from './modules/sub-module/sub-module.module';
import { CompanyModule } from './modules/company/company.module';
import { ModuleModule } from './modules/module/module.module';
import { UsersModule } from './modules/users/users.module';
import { RolesModule } from './modules/roles/roles.module';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';
import { AppThrottlerGuard } from './common/guards/app-throttler.guard';
import { AppController } from './app.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthModule } from './auth/auth.module';
import { AppService } from './app.service';
import { Module } from '@nestjs/common';
import { InventoryModule } from './modules/inventory/inventory.module';
import { SalesModule } from './modules/sales/sales.module';
import { ContactsModule } from './modules/contacts/contacts.module';
import { PurchasesModule } from './modules/purchases/purchases.module';
import { ConfigurationModule } from './modules/configuration/configuration.module';
import { StorageModule } from './modules/storage/storage.module';
import { HumanResourcesModule } from './modules/human-resources/human-resources.module';
import { AppointmentsModule } from './modules/appointments/appointments.module';
import { CampeonatoModule } from './modules/campeonato/campeonato.module';
import { TechnicalServiceModule } from './modules/technical-service/technical-service.module';
import { CompanyCleanModule } from './modules/company-clean/company-clean.module';
import { MailModule } from './modules/mail/mail.module';
import { BulkImportsModule } from './modules/bulk-imports/bulk-imports.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    ThrottlerModule.forRoot([
      {
        ttl: Number(process.env.THROTTLE_TTL_MS || 60000),
        limit: Number(process.env.THROTTLE_LIMIT || 120),
      },
    ]),
    ScheduleModule.forRoot(),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        let databaseUrl = config.get<string>('DATABASE_URL')?.trim();
        if (databaseUrl) {
          // Si el usuario dejó los corchetes [MI_CLAVE] de la plantilla de Supabase, quitarlos automáticamente
          databaseUrl = databaseUrl.replace(/^(postgresql?:\/\/[^:]+:)\[([^\]]+)\]@/i, '$1$2@');
        }
        const host = config.get<string>('DATABASE_HOST', 'localhost');
        const useSsl =
          config.get<string>('DATABASE_SSL') === 'true' ||
          host.includes('supabase.co') ||
          host.includes('supabase.com') ||
          Boolean(databaseUrl && databaseUrl.includes('supabase'));

        const isVercel = Boolean(process.env.VERCEL);
        return {
          type: 'postgres',
          ...(databaseUrl
            ? { url: databaseUrl }
            : {
              host,
              port: Number(config.get<number>('DATABASE_PORT', 5432)),
              username: config.get<string>('DATABASE_USER', 'postgres'),
              password: config.get<string>('DATABASE_PASSWORD', ''),
              database: config.get<string>('DATABASE_NAME', 'db_deskounta'),
            }),
          ssl: useSsl ? { rejectUnauthorized: false } : false,
          retryAttempts: isVercel ? 1 : 2,
          retryDelay: 1000,
          autoLoadEntities: true,
          // En Vercel Serverless NUNCA sincronizar en cada invocación lambda (evita timeout 500 FUNCTION_INVOCATION_FAILED)
          synchronize: isVercel ? false : config.get<string>('DATABASE_SYNCHRONIZE', 'true') === 'true',
        };
      },
    }),
    AuthModule,
    UsersModule,
    CompanyModule,
    BranchCompanyModule,
    UserCompanyModule,
    RolesModule,
    RolesTemplatesModule,
    PermissionsTemplatesModule,
    subModulesModule,
    ModuleModule,
    InventoryModule,
    SalesModule,
    ContactsModule,
    PurchasesModule,
    ConfigurationModule,
    StorageModule,
    HumanResourcesModule,
    AppointmentsModule,
    CampeonatoModule,
    TechnicalServiceModule,
    CompanyCleanModule,
    MailModule,
    BulkImportsModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: AppThrottlerGuard,
    },
  ],
})

export class AppModule { }
