import { describe, expect, it, vi } from 'vitest';
import { HttpException, ServiceUnavailableException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import type { Request } from 'express';
import { ZodValidationException, ZodValidationPipe } from 'nestjs-zod';
import { LANGUAGE_CODES } from '@chatofy/types';
import { InMemoryCreditLedger } from '../../../../test/utils/in-memory-credit-ledger';
import { CodedHttpException } from '../../../libs/common/exceptions/coded-http.exception';
import { UserThrottlerGuard } from '../../../libs/auth-guard/user-throttler.guard';
import { START_MIN_CREDIT_SECONDS } from '../../../libs/credit-pricing/credit-pricing';
import { TranslateRequestDto } from './dto/translate.dto';
import { VoicePreviewRequestDto } from './dto/voices.dto';
import {
  TranslateController,
  VOICE_PREVIEWS_PER_MINUTE,
} from './translate.controller';
import { VOICE_PREVIEW_SAMPLE } from './voice-preview-sample';
import { LanguageUnavailableException } from '../../../libs/common/exceptions/language-unavailable.exception';
import { DeclaredLanguageIdentifier } from './session/language-identifier';
import type { PipelineTranslatorService } from './services/pipeline-translator.service';
import type { SpeechLanguageSupport } from './providers/speech-language-support';

/**
 * The one thing worth a dedicated unit test on this controller: a language no
 * configured engine serves has to answer with a status the CALLER did not
 * cause, not a 400 that tells someone who sent a perfectly valid request to go
 * fix it.
 */

const REQUEST: TranslateRequestDto = {
  audioBase64: Buffer.from('audio').toString('base64'),
  audioMimeType: 'audio/webm',
  languagePair: { source: 'vi', target: 'en' },
  voiceGender: 'female',
  speed: 1,
};

const USER_ID = 'user-1';
const HTTP = { auth: { userId: USER_ID } } as unknown as Request;

function controllerWith(
  refusal: string | null,
  ledger: InMemoryCreditLedger = fundedLedger(10),
): {
  controller: TranslateController;
  translateTurn: ReturnType<typeof vi.fn>;
  synthesize: ReturnType<typeof vi.fn>;
  refusalOf: ReturnType<typeof vi.fn>;
} {
  const translateTurn = vi.fn().mockResolvedValue({
    sourceText: 'xin chào',
    targetText: 'hello',
    audioBase64: '',
    audioMimeType: 'audio/mpeg',
  });
  const synthesize = vi.fn().mockResolvedValue({
    bytes: new Uint8Array([82, 73, 70, 70]),
    mimeType: 'audio/wav',
  });
  const pipeline = {
    translateTurn,
    synthesize,
  } as unknown as PipelineTranslatorService;
  const refusalOf = vi.fn().mockReturnValue(refusal);
  const languageSupport = {
    refusal: refusalOf,
  } as unknown as SpeechLanguageSupport;
  const controller = new TranslateController(
    pipeline,
    languageSupport,
    new DeclaredLanguageIdentifier(),
    ledger,
  );
  return { controller, translateTurn, synthesize, refusalOf };
}

/** A ledger whose one user holds `credits` whole credits and no Free grant. */
function fundedLedger(credits: number): InMemoryCreditLedger {
  const ledger = new InMemoryCreditLedger({ freeCredits: 0 });
  if (credits > 0) ledger.seed(USER_ID, credits);
  return ledger;
}

describe('TranslateController', () => {
  it('answers a missing engine with a 503 LanguageUnavailableException, not a 400', async () => {
    const { controller } = controllerWith(
      'This server cannot speak fr right now',
    );

    const attempt = controller.translate(HTTP, REQUEST);

    await expect(attempt).rejects.toBeInstanceOf(LanguageUnavailableException);
    await expect(attempt).rejects.toMatchObject({
      message: 'This server cannot speak fr right now',
    });
  });

  it('reports the exact 503 status the caller sees', async () => {
    const { controller } = controllerWith(
      'This server cannot speak fr right now',
    );

    try {
      await controller.translate(HTTP, REQUEST);
      expect.unreachable('expected the language refusal to throw');
    } catch (err) {
      expect((err as LanguageUnavailableException).getStatus()).toBe(503);
    }
  });

  it('translates normally when the language is served', async () => {
    const { controller } = controllerWith(null);

    await expect(controller.translate(HTTP, REQUEST)).resolves.toMatchObject({
      targetText: 'hello',
    });
  });

  it('refuses an account under one credit with 402 CREDITS_EXHAUSTED before any provider call', async () => {
    const ledger = new InMemoryCreditLedger({ freeCredits: 0 });
    await ledger.grant({
      userId: USER_ID,
      source: 'promo',
      amount: START_MIN_CREDIT_SECONDS - 1,
      externalRef: 'promo:short',
    });
    const { controller, translateTurn } = controllerWith(null, ledger);

    const err = await controller
      .translate(HTTP, REQUEST)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CodedHttpException);
    expect((err as CodedHttpException).code).toBe('CREDITS_EXHAUSTED');
    expect((err as CodedHttpException).getStatus()).toBe(402);
    expect(translateTurn).not.toHaveBeenCalled();
  });

  it('admits exactly one credit, and charges nothing for the turn', async () => {
    const ledger = new InMemoryCreditLedger({ freeCredits: 0 });
    await ledger.grant({
      userId: USER_ID,
      source: 'promo',
      amount: START_MIN_CREDIT_SECONDS,
      externalRef: 'promo:one',
    });
    const { controller } = controllerWith(null, ledger);

    await expect(controller.translate(HTTP, REQUEST)).resolves.toMatchObject({
      targetText: 'hello',
    });
    expect((await ledger.balance(USER_ID)).available).toBe(
      START_MIN_CREDIT_SECONDS,
    );
  });

  it('fails closed with 503 when the balance cannot be read', async () => {
    const ledger = fundedLedger(10);
    ledger.setUnavailable(true);
    const { controller, translateTurn } = controllerWith(null, ledger);

    await expect(controller.translate(HTTP, REQUEST)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(translateTurn).not.toHaveBeenCalled();
  });

  it('is throttled per account', () => {
    // Read through the descriptor: the route handler is metadata's key here,
    // never called, so taking it off the prototype unbound is the point.
    const handler = Object.getOwnPropertyDescriptor(
      TranslateController.prototype,
      'translate',
    )?.value as object;
    const guards = Reflect.getMetadata(GUARDS_METADATA, handler) as unknown[];
    expect(guards).toContain(UserThrottlerGuard);
  });

  // The undeclared source is a streaming-session value only. REST keeps the
  // declared pair, so the global pipe — the one `AllExceptionsFilter` maps to
  // 400 VALIDATION_FAILED — refuses it before the controller runs.
  it('refuses a detect source with a 400 validation failure, before the controller runs', () => {
    const pipe = new ZodValidationPipe();
    const body = {
      ...REQUEST,
      languagePair: { source: 'detect', target: 'en' },
    };

    let thrown: unknown;
    try {
      pipe.transform(body, { type: 'body', metatype: TranslateRequestDto });
    } catch (err) {
      thrown = err;
    }

    expect(thrown).toBeInstanceOf(ZodValidationException);
    expect((thrown as ZodValidationException).getStatus()).toBe(400);
  });

  it('still takes a declared pair through the same pipe', () => {
    const pipe = new ZodValidationPipe();
    expect(
      pipe.transform(REQUEST, { type: 'body', metatype: TranslateRequestDto }),
    ).toMatchObject({ languagePair: { source: 'vi', target: 'en' } });
  });
});

const PREVIEW: VoicePreviewRequestDto = {
  language: 'vi',
  voice: 'p225',
  gender: 'female',
  speed: 1.25,
};

/** A route handler, read off the prototype as metadata's key — never called. */
function routeHandler(name: keyof TranslateController): object {
  return Object.getOwnPropertyDescriptor(TranslateController.prototype, name)
    ?.value as object;
}

describe('TranslateController.previewVoice', () => {
  it('speaks the server-owned sample in the requested voice and returns it as base64', async () => {
    const { controller, synthesize } = controllerWith(null);

    await expect(controller.previewVoice(PREVIEW)).resolves.toEqual({
      audioBase64: Buffer.from([82, 73, 70, 70]).toString('base64'),
      audioMimeType: 'audio/wav',
    });
    expect(synthesize).toHaveBeenCalledWith({
      text: VOICE_PREVIEW_SAMPLE.vi,
      language: 'vi',
      voiceGender: 'female',
      speed: 1.25,
      voice: 'p225',
    });
  });

  // The live path forwards a token unchecked and the backend falls back to the
  // gender's voice; a preview that rejected it would promise a failure the
  // call itself never has.
  it('forwards an unknown voice token as-is, like a live turn does', async () => {
    const { controller, synthesize } = controllerWith(null);

    await controller.previewVoice({ ...PREVIEW, voice: 'not-in-catalog' });

    expect(synthesize).toHaveBeenCalledWith(
      expect.objectContaining({
        voice: 'not-in-catalog',
        voiceGender: 'female',
      }),
    );
  });

  it('asks only whether the language can be spoken, never whether it can be recognised', async () => {
    const { controller, refusalOf } = controllerWith(null);

    await controller.previewVoice({ ...PREVIEW, language: 'zh' });

    expect(refusalOf).toHaveBeenCalledWith({
      recognition: null,
      spoken: 'zh',
      voiceOutput: true,
    });
  });

  it('refuses a language the TTS backend does not serve with a 503, before synthesizing', async () => {
    const { controller, synthesize } = controllerWith(
      'This server cannot speak zh right now',
    );

    const err = await controller
      .previewVoice({ ...PREVIEW, language: 'zh' })
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(LanguageUnavailableException);
    expect((err as LanguageUnavailableException).getStatus()).toBe(503);
    expect((err as Error).message).toBe(
      'This server cannot speak zh right now',
    );
    expect(synthesize).not.toHaveBeenCalled();
  });

  it('is not gated on credits and charges none', async () => {
    const ledger = fundedLedger(0);
    const { controller, synthesize } = controllerWith(null, ledger);

    await expect(controller.previewVoice(PREVIEW)).resolves.toMatchObject({
      audioMimeType: 'audio/wav',
    });
    expect(synthesize).toHaveBeenCalledOnce();
    expect((await ledger.balance(USER_ID)).available).toBe(0);
  });

  it('answers a repeated request from the last synthesis', async () => {
    const { controller, synthesize } = controllerWith(null);

    const first = await controller.previewVoice(PREVIEW);
    await expect(controller.previewVoice({ ...PREVIEW })).resolves.toEqual(
      first,
    );
    expect(synthesize).toHaveBeenCalledOnce();

    await controller.previewVoice({ ...PREVIEW, speed: 0.5 });
    expect(synthesize).toHaveBeenCalledTimes(2);
  });

  it('answers 429 while the process has its ceiling of samples in flight', async () => {
    const { controller, synthesize } = controllerWith(null);
    let release!: () => void;
    const done = new Promise<void>((resolve) => (release = resolve));
    synthesize.mockReturnValue(
      done.then(() => ({ bytes: new Uint8Array([1]), mimeType: 'audio/wav' })),
    );
    // Distinct requests, as N accounts would send: none is a cache hit.
    const inFlight = [
      controller.previewVoice({ ...PREVIEW, speed: 0.75 }),
      controller.previewVoice({ ...PREVIEW, speed: 1.5 }),
    ];

    const err = await controller
      .previewVoice({ ...PREVIEW, speed: 2 })
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(HttpException);
    expect((err as HttpException).getStatus()).toBe(429);
    expect(synthesize).toHaveBeenCalledTimes(2);
    release();
    await Promise.all(inFlight);
  });

  it('is throttled per account at its own, lower limit', () => {
    const handler = routeHandler('previewVoice');
    const guards = Reflect.getMetadata(GUARDS_METADATA, handler) as unknown[];
    expect(guards).toContain(UserThrottlerGuard);
    // `@Throttle` stores each named throttler's limit under
    // `THROTTLER:LIMIT<name>`; the package does not export the key.
    expect(Reflect.getMetadata('THROTTLER:LIMITdefault', handler)).toBe(
      VOICE_PREVIEWS_PER_MINUTE,
    );
  });

  it('has a sample sentence for every registry language', () => {
    for (const language of LANGUAGE_CODES) {
      expect(VOICE_PREVIEW_SAMPLE[language].trim()).not.toBe('');
    }
  });

  // The schema is strict: a caller that sends its own text must be told no,
  // not quietly hear the sample — this route must never speak caller text.
  it('refuses a body carrying text with a 400, before the controller runs', () => {
    const pipe = new ZodValidationPipe();

    let thrown: unknown;
    try {
      pipe.transform(
        { ...PREVIEW, text: 'say anything I like' },
        { type: 'body', metatype: VoicePreviewRequestDto },
      );
    } catch (err) {
      thrown = err;
    }

    expect(thrown).toBeInstanceOf(ZodValidationException);
    expect((thrown as ZodValidationException).getStatus()).toBe(400);
  });

  it('refuses a speed outside the picker range with a 400', () => {
    const pipe = new ZodValidationPipe();
    expect(() => {
      pipe.transform(
        { ...PREVIEW, speed: 3 },
        { type: 'body', metatype: VoicePreviewRequestDto },
      );
    }).toThrow(ZodValidationException);
  });
});
