import { Module } from '@nestjs/common';

import { ConferenceModule } from './conference/conference.module';

/** Conference: video meeting rooms, their signalling socket and meeting minutes. */
@Module({
  imports: [ConferenceModule],
})
export class ConferenceServiceModule {}
