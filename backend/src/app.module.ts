// ============================================================
// Clyptus Job Portal - Platform Super Admin Root App Module
// ============================================================

import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import configuration from './config/configuration';
import { HealthModule } from './health/health.module';
import { PrismaModule } from './database/prisma.module';
import { AuthSecurityModule } from './common/security/auth-security.module';
import { AuditModule } from './modules/audit/audit.module';
import { IntegrationsModule } from './integrations/integrations.module';
import { PlatformModule } from './modules/platform/platform.module';
import { OrgModule } from './modules/org/org.module';
import { PublicModule } from './modules/public/public.module';
import { CandidateModule } from './modules/candidate/candidate.module';
import { VideoProfileModule } from './modules/candidate/video-profile/video-profile.module';
import { CandidateAiInterviewModule } from './modules/candidate/ai-interview/candidate-ai-interview.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
    }),
    PrismaModule,
    AuthSecurityModule,
    HealthModule,
    AuditModule,
    IntegrationsModule,
    PlatformModule,
    OrgModule,
    PublicModule,
    CandidateModule,
    VideoProfileModule,
    CandidateAiInterviewModule,
  ],
})
export class AppModule {}
