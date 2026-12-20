import pytest
import spacy

from sentences import split


@pytest.fixture(scope="module")
def nlp():
    return spacy.load("de_core_news_md")


def lemmas(nlp, cues):
    return [sentence.lemmas for sentence in split(nlp, cues)]


def test_inflected_forms_count_as_their_lemma(nlp):
    assert lemmas(nlp, ["Wir gingen nach Hause."]) == [["wir", "gehen", "nach", "haus"]]


def test_separable_verb_is_rejoined(nlp):
    assert lemmas(nlp, ["Er fängt gerade an."]) == [["er", "anfangen", "gerade"]]


def test_names_numbers_and_punctuation_do_not_count(nlp):
    assert lemmas(nlp, ["Anna kommt um 8 Uhr!"]) == [["kommen", "um", "uhr"]]


def test_repeated_words_count_every_time(nlp):
    assert lemmas(nlp, ["Wir gehen.", "Wir gehen."]) == [["wir", "gehen"], ["wir", "gehen"]]


def test_tokens_without_a_letter_do_not_count(nlp):
    assert lemmas(nlp, ["Ja - 100 % sicher, ♪"]) == [["ja", "sicher"]]
