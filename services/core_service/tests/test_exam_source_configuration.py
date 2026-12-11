"""Real deployment settings feed the existing fail-closed exam source config."""
import runpy
from pathlib import Path
import pytest
from quizzes.exam_config import get_configuration

KK = 'm094_profile_kk_v1'
RU = 'm094_profile_ru_v1'


def load_sources(monkeypatch, settings, raw):
    if raw is None:
        monkeypatch.delenv('EXAM_SOURCE_MODES', raising=False)
    else:
        monkeypatch.setenv('EXAM_SOURCE_MODES', raw)
    loaded = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'core' / 'settings.py'))
    # The old settings module ignores this environment variable entirely.
    sources = loaded.get('EXAM_SOURCE_MODES', {})
    monkeypatch.setattr(settings, 'EXAM_SOURCE_MODES', sources, raising=False)
    return sources


def test_default_keeps_fixed_sources(monkeypatch, settings):
    assert load_sources(monkeypatch, settings, None) == {}
    assert get_configuration(KK)['content_source'] == 'legacy_quiz'
    assert get_configuration(RU)['content_source'] == 'legacy_quiz'


def test_local_kazakh_opt_in_does_not_enable_russian(monkeypatch, settings):
    assert load_sources(monkeypatch, settings, '{"m094_profile_kk_v1":"question_bank"}') == {KK: 'question_bank'}
    assert get_configuration(KK)['content_source'] == 'question_bank'
    assert get_configuration(RU)['content_source'] == 'legacy_quiz'


@pytest.mark.parametrize('raw', ['', '{', 'not-json', 'null', '[]', 'true', '7', '{"unknown":"question_bank"}'])
def test_invalid_env_never_silently_uses_fixed_source(monkeypatch, settings, raw):
    load_sources(monkeypatch, settings, raw)
    for key in (KK, RU):
        config = get_configuration(key)
        assert config['content_source'] == 'invalid'
        assert config.get('unavailable_reason')


@pytest.mark.parametrize('raw', ['{"m094_profile_kk_v1":"random"}', '{"m094_profile_kk_v1":null}'])
def test_bad_mode_blocks_selected_profile(monkeypatch, settings, raw):
    load_sources(monkeypatch, settings, raw)
    assert get_configuration(KK)['content_source'] == 'invalid'
    assert get_configuration(RU)['content_source'] == 'legacy_quiz'