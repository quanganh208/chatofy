import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { TtsVoice, TtsVoiceCatalog } from '@chatofy/ai-providers';
import { createZodDto } from 'nestjs-zod';
import {
  voicePreviewRequestSchema,
  voicePreviewResponseSchema,
  type VoiceGender,
} from '@chatofy/types';

/**
 * One voice `GET /translate/voices` offers, as a caller sees it.
 *
 * Hand-written with `@ApiProperty` rather than derived through `createZodDto`,
 * because `TtsVoice` is a provider-contract INTERFACE and has no zod schema to
 * derive from. `implements TtsVoice` is what keeps the two from drifting: a
 * field added to the contract stops this file compiling.
 */
export class TtsVoiceDto implements TtsVoice {
  @ApiProperty({
    description:
      'How the running backend addresses this voice. OPAQUE — an integer id to one engine, a preset name to another. Send it back verbatim; never parse it or hardcode one.',
    example: 'p225',
  })
  token!: string;

  @ApiProperty({
    description: 'Human-readable name, written by someone who listened to it.',
    example: 'Linh (warm, northern)',
  })
  label!: string;

  @ApiProperty({
    description: 'The one portable way of naming a voice across backends.',
    enum: ['female', 'male'],
    example: 'female',
  })
  gender!: VoiceGender;
}

/**
 * `GET /translate/voices` success payload.
 *
 * An EMPTY list is a real answer meaning "this backend offers no choice", and a
 * client should fall back to picking by gender alone. It is not the same as the
 * call failing — collapsing the two makes a stopped sidecar indistinguishable
 * from a backend that simply has one voice.
 */
export class VoicesResponseDto implements TtsVoiceCatalog {
  @ApiProperty({ type: [TtsVoiceDto] })
  voices!: TtsVoiceDto[];

  @ApiPropertyOptional({
    description:
      "Whether the running backend's engine for this language honours a playback rate at all. FALSE means the client should hide the rate control rather than offer one that silently does nothing — the Vietnamese engine ignores `speed` entirely, unlike the English one, even though both speak registry languages. Absent means UNKNOWN (a speech sidecar deployed before this field existed): a client should keep the rate control visible rather than read it as false.",
    example: true,
  })
  speedAdjustable?: boolean;
}

/**
 * `POST /translate/voices/preview` request body (validated by the global
 * ZodValidationPipe). Strict upstream, so a `text` field is a 400, not ignored.
 */
export class VoicePreviewRequestDto extends createZodDto(
  voicePreviewRequestSchema,
) {}

/** `POST /translate/voices/preview` success payload, for the OpenAPI envelope. */
export class VoicePreviewResponseDto extends createZodDto(
  voicePreviewResponseSchema,
) {}
