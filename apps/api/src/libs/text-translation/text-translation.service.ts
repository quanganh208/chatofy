import { Injectable, Logger } from '@nestjs/common';
import type { LlmCallPurpose, TranslationHints } from '@chatofy/ai-providers';
import type { LanguageCode } from '@chatofy/types';
import { AiProvidersFactory } from '../ai-provider-registry/ai-providers.factory';
import {
  translateInTargetScript,
  type ScriptRetry,
} from './foreign-script-retry';
import { mapProviderError } from './provider-error-mapping';
import type { TranslationMap } from './translation-map';

/** One text translated into one target. */
export interface TextTranslateRequest {
  text: string;
  source: LanguageCode;
  target: LanguageCode;
  models?: string[];
  hints?: TranslationHints;
  /** Finished source utterances from earlier in this conversation, oldest first. */
  context?: string[];
  /** The turn picks up an utterance the client's length ceiling cut. */
  continuesCut?: boolean;
  /**
   * Called with each piece of the translation as it is written.
   *
   * Passed straight through; a provider that cannot stream never calls it.
   * `restart` marks the first piece of an attempt — a provider may abandon
   * one key and retry on another, and a caller that appends blindly would
   * splice two different translations together.
   */
  onChunk?: (delta: string, restart: boolean) => void;
  /** One more call if the answer leaks a foreign script; see `ScriptRetry`. */
  scriptRetry?: ScriptRetry;
  /** Which lane asked; logged only. */
  purpose?: LlmCallPurpose;
}

/** One text translated into every target at once. */
export interface TextTranslateAllRequest {
  text: string;
  source: LanguageCode;
  targets: readonly LanguageCode[];
  models?: string[];
  hints?: TranslationHints;
  context?: string[];
  continuesCut?: boolean;
  scriptRetry?: ScriptRetry;
  purpose?: LlmCallPurpose;
  /**
   * Told once, when the PRIMARY target's first piece of text arrives. A
   * measurement hook: the extras are not timed, and no text is passed on.
   */
  onFirstToken?: () => void;
}

/**
 * Text in, text out: the translator every service shares.
 *
 * The live speech pipeline reaches it after transcribing, and a meeting's chat
 * reaches it directly with typed text. Both resolve the provider through the
 * same `AiProvidersFactory`, so a selection change or a key cooldown applies to
 * both at once, and both see the same exceptions for the same provider fault.
 * The caller's LLM-call scope is ambient (async-local), so a call made here is
 * attributed to whichever lane asked.
 */
@Injectable()
export class TextTranslationService {
  private readonly logger = new Logger(TextTranslationService.name);

  constructor(private readonly providers: AiProvidersFactory) {}

  /**
   * Translate text that has already been transcribed.
   *
   * Split out for the live translation, which works from the running transcript
   * rather than from audio, so re-transcribing to reach the translator would
   * pay twice for a reading it already has.
   */
  async translate(req: TextTranslateRequest): Promise<string> {
    try {
      const trio = this.providers.makeProviders();
      // Every answer, streamed or final, is rendered in its target's script
      // (Simplified for Chinese), and a final one may be retried once.
      return await translateInTargetScript(
        async (onChunk) => {
          const start = Date.now();
          const { text, model } = await trio.translation.translate({
            text: req.text,
            sourceLanguage: req.source,
            targetLanguage: req.target,
            models: req.models,
            hints: req.hints,
            context: req.context,
            continuesCut: req.continuesCut,
            onChunk,
            purpose: req.purpose,
          });
          this.logger.log(
            `translate(${model ?? trio.translation.name}) ${Date.now() - start}ms`,
          );
          return text;
        },
        req,
        this.logger,
      );
    } catch (err) {
      return mapProviderError(err, this.logger);
    }
  }

  /**
   * `translate`, fanned out over every target — the shape a turn's FINAL
   * translation always takes, whether that turn has one target or several.
   *
   * `Promise.all`, not a sequential loop: each target is an independent
   * request against (today) the same model ladder, and a turn with several
   * targets must not wait on them one at a time. One target costs exactly what
   * a single `translate` call always cost.
   *
   * The first target is the turn's primary (the plan's `spoken`) and its
   * failure is the call's. Every later one is an extra (`alsoTranslateInto`, or
   * a chat message's other room languages): one that fails is logged and left
   * out of the map, so a room's zh listener losing a line never costs its en
   * listener theirs.
   */
  async translateAll(req: TextTranslateAllRequest): Promise<TranslationMap> {
    // A transcript-only turn: nothing to translate into, so no provider call.
    if (req.targets.length === 0) return {};
    const onFirstToken = req.onFirstToken;
    let firstTokenSeen = false;
    const translating = req.targets.map((target, index) =>
      this.translate({
        text: req.text,
        source: req.source,
        target,
        models: req.models,
        hints: req.hints,
        context: req.context,
        continuesCut: req.continuesCut,
        scriptRetry: req.scriptRetry,
        purpose: req.purpose,
        ...(index === 0 && onFirstToken
          ? {
              onChunk: () => {
                if (firstTokenSeen) return;
                firstTokenSeen = true;
                onFirstToken();
              },
            }
          : {}),
      }),
    );
    // All settled together, so no rejection is ever left unhandled while
    // another target is still awaited.
    const [primary, ...extras] = await Promise.allSettled(translating);
    if (primary!.status === 'rejected') throw primary!.reason;
    const translations: TranslationMap = { [req.targets[0]!]: primary!.value };
    extras.forEach((result, index) => {
      const target = req.targets[index + 1]!;
      if (result.status === 'fulfilled') {
        translations[target] = result.value;
        return;
      }
      this.logger.warn(
        `translation into ${target} failed, left out: ${result.reason instanceof Error ? result.reason.message : String(result.reason)}`,
      );
    });
    return translations;
  }
}
