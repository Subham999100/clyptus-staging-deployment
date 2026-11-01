// ============================================================
// Clyptus Job Portal - Platform Super Admin Backend Bootstrap
// ============================================================

import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { json, urlencoded } from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { buildAllowedOrigins, buildHelmetOptions, buildServerTimeouts, isSwaggerEnabled } from './config/http.config';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  // Body parsing is configured explicitly below (size limits + rawBody for the Razorpay webhook signature check).
  const app = await NestFactory.create(AppModule, { bodyParser: false });

  const configService = app.get(ConfigService);

  const port = configService.get<number>('port', 3000);
  const apiPrefix = configService.get<string>('apiPrefix', '/api/v1');

  // Correct req.ip behind the reverse proxy (Caddy). TRUST_PROXY = number of hops, or false.
  (app as any).set('trust proxy', configService.get<number | false>('trustProxy', false));

  // Set Global API Prefix
  app.setGlobalPrefix(apiPrefix.replace(/^\//, ''));

  // Security headers
  app.use(helmet(buildHelmetOptions() as any));

  // Explicit body size limits (override with BODY_LIMIT, e.g. "2mb"). Multipart uploads are limited by multer.
  const bodyLimit = process.env.BODY_LIMIT?.trim() || '1mb';
  const keepRawBody = (req: any, _res: any, buf: Buffer) => {
    req.rawBody = buf;
  };
  app.use(json({ limit: bodyLimit, verify: keepRawBody }));
  app.use(urlencoded({ extended: true, limit: bodyLimit }));

  // CORS: no implicit localhost origins in production/staging
  app.enableCors({
    origin: buildAllowedOrigins(),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  });

  // Global Validation Pipe with strict whitelisting.
  // forbidNonWhitelisted stays opt-in (STRICT_DTO=true): enabling it by default would 400 any frontend
  // payload carrying an extra property, and the SPA payloads could not be exhaustively verified here.
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: process.env.STRICT_DTO === 'true',
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  // Global Exception Filter (prevents sensitive error/stack leaks)
  app.useGlobalFilters(new HttpExceptionFilter());

  // Global Response Interceptor
  app.useGlobalInterceptors(new TransformInterceptor());

  // Graceful shutdown (SIGTERM/SIGINT -> onModuleDestroy -> Prisma $disconnect)
  app.enableShutdownHooks();

  // OpenAPI / Swagger Documentation (ENABLE_SWAGGER=true, or any non-production env)
  const swaggerOn = isSwaggerEnabled();
  if (swaggerOn) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Clyptus Job Portal - Platform Super Admin API')
      .setDescription(
        'High-privilege platform control APIs for multi-organisation management, token economy, audit logs, and security governance.',
      )
      .setVersion('1.0.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  const server = await app.listen(port);
  const timeouts = buildServerTimeouts();
  server.keepAliveTimeout = timeouts.keepAliveTimeout;
  server.headersTimeout = timeouts.headersTimeout;
  server.requestTimeout = timeouts.requestTimeout;

  logger.log(`================================================================`);
  logger.log(`Clyptus Platform Super Admin Backend running on port ${port}`);
  logger.log(`API Base URL: http://localhost:${port}${apiPrefix}`);
  logger.log(swaggerOn ? `Swagger Docs: http://localhost:${port}/api/docs` : 'Swagger Docs: disabled');
  logger.log(`================================================================`);
}

bootstrap();
