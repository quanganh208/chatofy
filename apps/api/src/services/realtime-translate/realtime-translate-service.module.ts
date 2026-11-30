import { Module } from '@nestjs/common';

import { TranslateModule } from './translate/translate.module';

/**
 * Realtime translate: the `/ws/translate` socket and its speech pipeline, and
 * the meter that spends credits while a conversation runs.
 */
@Module({
  imports: [TranslateModule],
})
export class RealtimeTranslateServiceModule {}
