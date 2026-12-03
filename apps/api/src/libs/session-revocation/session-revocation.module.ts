import { Module } from '@nestjs/common';

import { SessionTerminator } from './session-terminator';

/**
 * The one `SessionTerminator` of a process. Identity's flows end sessions
 * through it; the socket gateways register with it; the revoke consumer closes
 * through it. A static module, so every importer shares one instance.
 */
@Module({
  providers: [SessionTerminator],
  exports: [SessionTerminator],
})
export class SessionRevocationModule {}
