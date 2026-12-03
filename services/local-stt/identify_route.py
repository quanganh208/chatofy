"""`POST /identify`: which of a few candidate languages a clip is in, with no decode.

For a caller that wants the language and nothing else: the API's wrong-pair
hint, which watches a declared session's finished turns for audio that keeps
coming back in the other language. Asking `/transcribe` with `candidates` would
answer the same question, but only after a full decode whose text is thrown
away; here the cost is the speech gate (when asked) and the identifier alone.

The candidate rules are `/transcribe`'s, shared through `check_candidates`, so
a list one endpoint refuses the other refuses for the same reason.
"""
import logging

from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from audio.decode import AudioTooLongError, DecodeError, decode_to_16k_mono
from audio.silero_speech import SileroSpeechGate
from audio.speech_duration import speech_duration_ms
from engines.base import SttBusyError
from engines.registry import SUPPORTED_LANGUAGES, EngineRegistry
from lid.decider import decide_language, lid_enabled

log = logging.getLogger(__name__)

_MALFORMED = "candidates must be two or more distinct languages"


def check_candidates(registry: EngineRegistry, candidates: list[str], language: str | None = None) -> None:
    """400 for a malformed list, 409 when there is nothing to identify with.

    `language`, when given, must be among the candidates: `/transcribe` decodes
    it when identification cannot run, so a list without it has no fallback.
    """
    distinct = len(candidates) >= 2 and len(set(candidates)) == len(candidates)
    if not distinct or (language is not None and language not in candidates):
        detail = _MALFORMED if language is None else f"{_MALFORMED}, including `language`"
        raise HTTPException(status_code=400, detail=detail)
    unknown = [lang for lang in candidates if lang not in SUPPORTED_LANGUAGES]
    if unknown:
        raise HTTPException(status_code=400, detail=f"unsupported candidates {unknown}")
    if not lid_enabled() or registry.lid is None:
        raise HTTPException(status_code=409, detail="language identification not enabled")
    if any(lang not in registry.lid_languages for lang in candidates):
        raise HTTPException(status_code=409, detail="language identification not enabled")


def identify_router(registry: EngineRegistry, speech_gate: SileroSpeechGate) -> APIRouter:
    """The route, bound to the app's own registry and gate rather than new ones."""
    router = APIRouter()

    @router.post("/identify")
    def identify(
        file: UploadFile = File(...),
        # Repeated form fields, as on `/transcribe`.
        candidates: list[str] = Form(default=[]),
        # 0 (the default) identifies whatever arrived. Above 0, Silero speech is
        # measured first and a clip under the floor answers `language: null`
        # without running the identifier: too little speech to be worth asking.
        min_speech_ms: int = Form(default=0),
    ) -> dict:
        if not registry.ready:
            raise HTTPException(status_code=503, detail="models not loaded")
        check_candidates(registry, candidates)

        try:
            samples = decode_to_16k_mono(file.file.read())
        except AudioTooLongError as err:
            raise HTTPException(status_code=413, detail=str(err)) from err
        except DecodeError as err:
            raise HTTPException(status_code=400, detail=str(err)) from err

        speech_ms: int | None = None
        if min_speech_ms > 0:
            try:
                speech_ms = speech_gate.speech_ms(samples)
            except SttBusyError as err:
                raise HTTPException(status_code=503, detail=str(err)) from err
            if speech_ms < min_speech_ms:
                return {"language": None, "speechMs": speech_ms}

        # Busy is a refusal here, unlike on `/transcribe`: there is no declared
        # decode to fall back on, and an unsure answer would only be discarded.
        try:
            decision = decide_language(registry.lid, samples, candidates)
        except SttBusyError as err:
            raise HTTPException(status_code=503, detail=str(err)) from err

        result: dict = {
            "language": decision.language,
            "languageConfidence": decision.confidence,
            # Same measure and name as on `/transcribe`: the units the
            # caller's confidence bars were tuned in, not the Silero count.
            "lidSpeechMs": speech_duration_ms(samples),
        }
        if speech_ms is not None:
            result["speechMs"] = speech_ms
        return result

    return router
