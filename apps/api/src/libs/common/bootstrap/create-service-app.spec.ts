import { afterEach, describe, expect, it, vi } from 'vitest';
import { Module, type INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MAIL_SENDER } from '../../mail/interfaces/mail-sender.interface';
import { binds } from './create-service-app';

@Module({
  providers: [{ provide: MAIL_SENDER, useValue: {} }],
  exports: [MAIL_SENDER],
})
class SendsMailModule {}

@Module({ imports: [SendsMailModule] })
class WithMailRoot {}

@Module({})
class WithoutMailRoot {}

describe('binds', () => {
  let app: INestApplicationContext | undefined;

  afterEach(async () => {
    vi.restoreAllMocks();
    await app?.close();
    app = undefined;
  });

  // An HTTP application built by NestFactory itself, as createServiceApp
  // builds one: neither the testing module nor a bare application context
  // runs its calls in the zone that turned a missed lookup into an exit.
  const create = async (root: unknown) => {
    app = await NestFactory.create(root as never, { logger: false });
    return app;
  };

  it('finds a token provided by any module in the graph', async () => {
    expect(binds(await create(WithMailRoot), MAIL_SENDER)).toBe(true);
  });

  it('answers false for a token nothing provides, without ending the process', async () => {
    const context = await create(WithoutMailRoot);
    // The zone's teardown is `process.exit(1)`; the runner would turn a real
    // exit into a throw that a try/catch lookup swallows, so watch for it.
    const exit = vi
      .spyOn(process, 'exit')
      .mockImplementation((() => undefined) as never);
    expect(binds(context, MAIL_SENDER)).toBe(false);
    expect(exit).not.toHaveBeenCalled();
  });
});
