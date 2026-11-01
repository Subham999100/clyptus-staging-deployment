// ============================================================
// Clyptus Job Portal - Platform Super Admin
// Global Integrations Module
// ============================================================

import { Global, Module } from '@nestjs/common';
import { CloudStorageService } from './storage/storage.service';
import { R2StorageService } from './storage/r2-storage.service';
import { PaymentGatewayService } from './payments/payment-gateway.service';
import { EmailService } from './email/email.service';
import { EmailOutboxWorker } from './email/email-outbox.worker';
import { OpenSearchService } from './opensearch/opensearch.service';
import { GeminiAiService } from './ai/gemini.service';
import { ObservabilityService } from './observability/observability.service';

@Global()
@Module({
  providers: [
    CloudStorageService,
    R2StorageService,
    PaymentGatewayService,
    EmailService,
    EmailOutboxWorker,
    OpenSearchService,
    GeminiAiService,
    ObservabilityService,
  ],
  exports: [
    CloudStorageService,
    R2StorageService,
    PaymentGatewayService,
    EmailService,
    OpenSearchService,
    GeminiAiService,
    ObservabilityService,
  ],
})
export class IntegrationsModule {}
