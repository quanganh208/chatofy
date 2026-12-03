import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Inject,
  Post,
  Query,
  Req,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import type { TtsVoiceCatalog } from '@chatofy/ai-providers';
import {
  DEFAULT_LANGUAGE_PAIR,
  LANGUAGE_CODES,
  languageCodeSchema,
  type TranslateResponse,
  type VoicePreviewResponse,
} from '@chatofy/types';
import { ApiEnvelopeResponse } from '../../../libs/common/swagger/api-envelope-response.helper';
import { ApiErrorResponses } from '../../../libs/common/swagger/api-error-response.helper';
import { CodedHttpException } from '../../../libs/common/exceptions/coded-http.exception';
import { LanguageUnavailableException } from '../../../libs/common/exceptions/language-unavailable.exception';
import { UserThrottlerGuard } from '../../../libs/auth-guard/user-throttler.guard';
import {
  CREDIT_LEDGER_CLIENT,
  LedgerUnavailableError,
  type CreditLedgerClientPort,
} from '../../../libs/credit-ledger-client/credit-ledger-client.port';
import { START_MIN_CREDIT_SECONDS } from '../../../libs/credit-pricing/credit-pricing';
import { TranslateRequestDto, TranslateResponseDto } from './dto/translate.dto';
import {
  VoicePreviewRequestDto,
  VoicePreviewResponseDto,
  VoicesResponseDto,
} from './dto/voices.dto';
import { VOICE_PREVIEW_SAMPLE } from './voice-preview-sample';
import {
  VoicePreviewBusyError,
  VoicePreviewCache,
} from './voice-preview-cache';
import { PipelineTranslatorService } from './services/pipeline-translator.service';
import { SpeechLanguageSupport } from './providers/speech-language-support';
import {
  LANGUAGE_IDENTIFIER,
  type LanguageIdentifier,
} from './session/language-identifier';
import { planForPair } from './session/turn-language-plan';

/**
 * The language `voices` answers for when the caller names none.
 *
 * Derived from the registry's own default language pair rather than written
 * as a literal: it is the language a fresh default conversation speaks its
 * translation in, which is the voice a client most likely wants before it has
 * asked for anything else.
 */
const DEFAULT_VOICES_LANGUAGE = DEFAULT_LANGUAGE_PAIR.target;

/** `POST /translate` calls per account per minute: each runs STT, an LLM and TTS. */
export const TRANSLATE_TURNS_PER_MINUTE = 20;

/**
 * `POST /translate/voices/preview` calls per account per minute. Lower than a
 * turn: a preview is uncharged, so this cap is the only thing between a
 * looping client and a speech sidecar that is busy serving real calls — and a
 * reader comparing voices needs a handful, not dozens.
 */
export const VOICE_PREVIEWS_PER_MINUTE = 6;

/**
 * Turn-based translation endpoint. Accepts a complete audio utterance (base64)
 * plus a language pair, returns the transcript, the translation, and
 * synthesized speech in the target language.
 *
 * Any two distinct languages of the registry in `@chatofy/types` form a pair
 * (`languagePairSchema`); an omitted pair means `DEFAULT_LANGUAGE_PAIR`. The raw payload is wrapped by
 * TransformInterceptor.
 *
 * Authenticated, despite what this comment used to say: `JwtAuthGuard` is
 * registered as a global `APP_GUARD` and nothing here is marked `@Public()`, so
 * every route on this controller requires a bearer token.
 */
@ApiTags('translate')
@Controller('translate')
export class TranslateController {
  /** Identical previews within a few minutes reuse one synthesis. */
  private readonly previews = new VoicePreviewCache();

  constructor(
    private readonly pipeline: PipelineTranslatorService,
    private readonly languageSupport: SpeechLanguageSupport,
    @Inject(LANGUAGE_IDENTIFIER)
    private readonly identifier: LanguageIdentifier,
    @Inject(CREDIT_LEDGER_CLIENT)
    private readonly ledger: CreditLedgerClientPort,
  ) {}

  /**
   * `@ApiBearerAuth()` is written per route here, not on the class, for the same
   * reason `@Public()` is: a class-level mark is inherited silently, and the
   * next route added would then claim an authentication requirement nobody
   * chose for it. It is documentation only — the guard is global — so being
   * explicit costs one line and keeps the padlock honest.
   */
  @Post()
  @ApiBearerAuth()
  @UseGuards(UserThrottlerGuard)
  @Throttle({ default: { limit: TRANSLATE_TURNS_PER_MINUTE, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Translate an audio utterance to speech in the target language',
    description: `Send a complete utterance as base64 audio plus a language pair (\`languagePair: { source, target }\`, default \`vi\` → \`en\`). Answers with the transcript, the translation, and synthesized speech in the target language. This is a ONE-turn, ONE-audio surface: the turn is still translated into every language the conversation language plan calls for, but only the first target (\`plan.spoken\`) is synthesized and returned — the same budget the streaming path applies to its own preview. The body carries audio, so it is large — the JSON body limit is 12 MB, and anything longer than a short utterance belongs on the WebSocket surface instead. Gated like a streaming start: an account with less than one credit available gets 402 \`CREDITS_EXHAUSTED\`, and 503 when the balance cannot be read. The turn itself is not charged. ${TRANSLATE_TURNS_PER_MINUTE} per minute per account.`,
  })
  @ApiEnvelopeResponse(TranslateResponseDto)
  @ApiErrorResponses(400, 401, 402, 429, 503)
  async translate(
    @Req() req: Request,
    @Body() body: TranslateRequestDto,
  ): Promise<TranslateResponse> {
    const audio = Buffer.from(body.audioBase64, 'base64');
    if (audio.length === 0) {
      throw new BadRequestException(
        'audioBase64 did not decode to any audio bytes',
      );
    }
    // Same helper and identifier the WS path uses in
    // `TranslationSessionService.start`, so the two transports never disagree
    // about what a given language pair is decided to mean.
    const plan = planForPair(
      body.languagePair ?? DEFAULT_LANGUAGE_PAIR,
      this.identifier,
    );
    // Checked before any provider call is spent on a language no configured
    // engine serves. REST always returns synthesized audio, so `voiceOutput`
    // is unconditionally true here.
    const languageRefusal = this.languageSupport.refusal({
      recognition: plan.recognition,
      spoken: plan.spoken,
      voiceOutput: true,
    });
    if (languageRefusal) {
      // 503, not 400: the caller asked for nothing malformed, this server
      // simply cannot serve the language right now — the identical fact the
      // WS path reports as its own `language_unavailable` event, in the
      // identical words.
      throw new LanguageUnavailableException(languageRefusal);
    }
    await this.requireStartCredit(req.auth!.userId);
    return this.pipeline.translateTurn(
      {
        audio: new Uint8Array(audio),
        mimeType: body.audioMimeType,
        voiceGender: body.voiceGender,
        speed: body.speed,
      },
      plan,
    );
  }

  /**
   * The same floor a streaming start must clear: at least one credit
   * available. Read before any provider call, so an account at zero cannot run
   * the paid pipeline here after the socket refused it. Fails closed: a balance
   * that cannot be read is a 503, never a free turn.
   */
  private async requireStartCredit(userId: string): Promise<void> {
    let available: number;
    try {
      ({ available } = await this.ledger.balance(userId));
    } catch (err) {
      if (err instanceof LedgerUnavailableError) {
        throw new ServiceUnavailableException(
          'credits cannot be checked right now; try again shortly',
        );
      }
      throw err;
    }
    if (available < START_MIN_CREDIT_SECONDS) {
      throw new CodedHttpException(
        'CREDITS_EXHAUSTED',
        402,
        'You are out of credits',
      );
    }
  }

  /**
   * Voices the running speech backend offers for a language.
   *
   * Answered from the backend itself rather than from a list kept here, because
   * which voices exist is a property of whatever is deployed. A client that
   * hardcoded them would be wrong the day the sidecar's engines changed — and
   * that is not hypothetical: a voice name meant for one backend once reached
   * another and took Vietnamese synthesis down entirely.
   *
   * An empty list is a real answer, meaning "this backend offers no choice", and
   * a client should show gender alone. It is NOT the same as this call failing,
   * and a caller must not collapse the two — a 401 or a stopped sidecar would
   * then be indistinguishable from a backend that simply has one voice.
   */
  @Get('voices')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'List the voices the running TTS backend offers',
    description:
      'Answered from the backend itself, not from a list kept in the API, because which voices exist is a property of whatever is deployed. Do not hardcode `token` values — they are opaque and change with the backend. An empty list means this backend offers no choice; show gender alone. That is a successful answer, not a failure.',
  })
  @ApiQuery({
    name: 'language',
    required: false,
    enum: LANGUAGE_CODES,
    description: `Which language to list voices for. Defaults to \`${DEFAULT_VOICES_LANGUAGE}\`.`,
  })
  @ApiEnvelopeResponse(VoicesResponseDto)
  @ApiErrorResponses(400, 401)
  async voices(@Query('language') language?: string): Promise<TtsVoiceCatalog> {
    const parsed = languageCodeSchema.safeParse(
      language ?? DEFAULT_VOICES_LANGUAGE,
    );
    if (!parsed.success) {
      throw new BadRequestException(
        `language must be one of: ${LANGUAGE_CODES.join(', ')}`,
      );
    }
    return this.pipeline.listVoices(parsed.data);
  }

  /**
   * Speak a fixed sample sentence in a chosen voice, so a reader can hear it
   * before saving it.
   *
   * The text is the server's ({@link VOICE_PREVIEW_SAMPLE}), which is why this
   * is uncharged and needs no credit floor: it can only ever say one sentence
   * per language. The voice token is forwarded exactly as a live turn forwards
   * it — not checked against the catalog here — so a stale token behaves the
   * way it does mid-call: the backend falls back to the gender's voice rather
   * than failing, and the reader hears what a call would actually sound like.
   */
  @Post('voices/preview')
  @ApiBearerAuth()
  @UseGuards(UserThrottlerGuard)
  @Throttle({ default: { limit: VOICE_PREVIEWS_PER_MINUTE, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Hear a voice speak a fixed sample sentence',
    description: `Synthesizes a short sample sentence the server owns for \`language\`, in the requested \`voice\` (a token from \`GET /translate/voices\`; absent means the gender's default) and \`speed\`. There is no text field — sending one is a 400. An unknown or stale \`voice\` token is not an error: the backend falls back to the gender's voice, exactly as during a call. A language the running speech backend cannot speak is a 503 with the same wording the streaming path uses. Not charged. ${VOICE_PREVIEWS_PER_MINUTE} per minute per account, and a 429 too while the server already has its few samples in flight for all accounts together; an identical request within a few minutes is answered from the last synthesis and never refused for that.`,
  })
  @ApiEnvelopeResponse(VoicePreviewResponseDto)
  @ApiErrorResponses(400, 401, 429, 503)
  async previewVoice(
    @Body() body: VoicePreviewRequestDto,
  ): Promise<VoicePreviewResponse> {
    // Nothing is recognised here, so only the speaking engine is asked about;
    // an STT engine that lacks this language must not stop a reader hearing
    // the voice they would get for it.
    const languageRefusal = this.languageSupport.refusal({
      recognition: null,
      spoken: body.language,
      voiceOutput: true,
    });
    if (languageRefusal) {
      throw new LanguageUnavailableException(languageRefusal);
    }
    try {
      return await this.previews.get(body, async () => {
        const speech = await this.pipeline.synthesize({
          text: VOICE_PREVIEW_SAMPLE[body.language],
          language: body.language,
          voiceGender: body.gender,
          speed: body.speed,
          voice: body.voice,
        });
        return {
          audioBase64: Buffer.from(speech.bytes).toString('base64'),
          audioMimeType: speech.mimeType,
        };
      });
    } catch (err) {
      // 429, not 503: nothing is wrong with the request or the backend, and the
      // same request succeeds once the samples in flight are done. Clients
      // already word a 429 here as "wait a moment".
      if (err instanceof VoicePreviewBusyError) {
        throw new HttpException(
          'Too many voice samples are being made right now — try again shortly',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      throw err;
    }
  }
}
