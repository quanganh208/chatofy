"""`POST /identify`: the language of a clip among its candidates, without a decode.

The contract cases run against a stubbed identifier so they need no Whisper
weights; the real-speech case needs the weights and a FLEURS clip, and skips
without either (see test_lid.py for where they come from).
"""
import pytest

from engines.base import SttBusyError
from test_lid import _clip, needs_lid, needs_models


def _post(client, audio: bytes, candidates=(), mime="audio/webm", **data):
    return client.post(
        "/identify",
        files={"file": ("clip", audio, mime)},
        data={"candidates": list(candidates), **data},
    )


class _StubIdentifier:
    """Stands in for the Whisper identifier: a fixed answer, and a record of calls."""

    def __init__(self, scores=None, error=None):
        self.scores = scores or {"vi": 0.9, "en": 0.1}
        self.error = error
        self.calls = 0
        self.loaded = True

    def probabilities(self, _samples, candidates):
        self.calls += 1
        if self.error is not None:
            raise self.error
        return {lang: self.scores[lang] for lang in candidates}

    def unload(self):
        pass


@pytest.fixture
def stub_lid(monkeypatch):
    """A loaded identifier serving every supported language, whether or not weights are seeded."""
    from app import registry

    stub = _StubIdentifier()
    monkeypatch.setenv("LOCAL_STT_LID", "on")
    monkeypatch.setattr(registry, "_lid", stub)
    return stub


@pytest.fixture
def no_decode(monkeypatch):
    """Fails the test if any engine is asked to decode."""
    from app import registry

    def decoded(*_args, **_kwargs):
        raise AssertionError("/identify must never decode")

    for lang in ("vi", "en", "zh"):
        engine = registry.get(lang)
        monkeypatch.setattr(engine, "transcribe", decoded)
        monkeypatch.setattr(engine, "transcribe_with_pauses", decoded, raising=False)


@needs_models
def test_identifies_the_candidate_with_the_highest_probability(client, webm_audio, stub_lid, no_decode):
    stub_lid.scores = {"vi": 0.2, "en": 0.8}
    res = _post(client, webm_audio, ["vi", "en"])
    assert res.status_code == 200
    body = res.json()
    assert body["language"] == "en"
    assert body["languageConfidence"] == pytest.approx(0.8)
    assert isinstance(body["lidSpeechMs"], int)
    assert "text" not in body
    # Ungated: no Silero measure was asked for, so none is reported.
    assert "speechMs" not in body
    assert stub_lid.calls == 1


@needs_models
def test_a_clip_over_the_floor_reports_its_speech(client, webm_audio, stub_lid, no_decode, monkeypatch):
    from app import speech_gate

    monkeypatch.setattr(speech_gate, "speech_ms", lambda _samples: 2400)
    body = _post(client, webm_audio, ["vi", "en"], min_speech_ms="2000").json()
    assert body["language"] == "vi"
    assert body["speechMs"] == 2400
    assert stub_lid.calls == 1


@needs_models
def test_a_clip_under_the_floor_answers_no_language_without_identifying(
    client, webm_audio, stub_lid, no_decode, monkeypatch
):
    from app import speech_gate

    monkeypatch.setattr(speech_gate, "speech_ms", lambda _samples: 800)
    res = _post(client, webm_audio, ["vi", "en"], min_speech_ms="2000")
    assert res.status_code == 200
    assert res.json() == {"language": None, "speechMs": 800}
    assert stub_lid.calls == 0


@needs_models
@pytest.mark.parametrize(
    "candidates",
    [[], ["vi"], ["vi", "vi"], ["vi", "fr"]],
    ids=["none", "one", "duplicate", "unsupported"],
)
def test_a_malformed_candidate_list_is_a_400(client, webm_audio, stub_lid, candidates):
    assert _post(client, webm_audio, candidates).status_code == 400
    assert stub_lid.calls == 0


@needs_models
def test_without_an_identifier_it_is_a_409(client, webm_audio, monkeypatch):
    from app import registry

    monkeypatch.setattr(registry, "_lid", None)
    assert _post(client, webm_audio, ["vi", "en"]).status_code == 409


@needs_models
def test_with_identification_switched_off_it_is_a_409(client, webm_audio, stub_lid, monkeypatch):
    monkeypatch.setenv("LOCAL_STT_LID", "off")
    assert _post(client, webm_audio, ["vi", "en"]).status_code == 409
    assert stub_lid.calls == 0


@needs_models
def test_a_busy_identifier_is_a_503(client, webm_audio, stub_lid):
    stub_lid.error = SttBusyError("saturated")
    assert _post(client, webm_audio, ["vi", "en"]).status_code == 503


@needs_models
def test_a_busy_speech_gate_is_a_503(client, webm_audio, stub_lid, monkeypatch):
    from app import speech_gate

    def busy(_samples):
        raise SttBusyError("saturated")

    monkeypatch.setattr(speech_gate, "speech_ms", busy)
    assert _post(client, webm_audio, ["vi", "en"], min_speech_ms="2000").status_code == 503
    assert stub_lid.calls == 0


@needs_models
def test_undecodable_audio_is_a_400(client, stub_lid):
    assert _post(client, b"not audio", ["vi", "en"]).status_code == 400


@needs_models
@needs_lid
@pytest.mark.parametrize("spoken", ["vi", "en"])
def test_real_speech_is_identified_as_transcribe_identifies_it(client, spoken, no_decode):
    body = _post(client, _clip(spoken), ["vi", "en"], mime="audio/wav").json()
    assert body["language"] == spoken
    assert 0.9 < body["languageConfidence"] <= 1.0
    assert 3000 <= body["lidSpeechMs"] <= 6500

