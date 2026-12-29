import pytest
import spacy

from sentences import split


@pytest.fixture(scope="module")
def nlp():
    return spacy.load("de_core_news_md")


def lemmas(nlp, cues):
    return [sentence.lemmas for sentence in split(nlp, cues)]


def forms(nlp, cues):
    return [sentence.forms for sentence in split(nlp, cues)]


def test_inflected_forms_count_as_their_lemma(nlp):
    assert lemmas(nlp, ["Wir gingen nach Hause."]) == [["wir", "gehen", "nach", "haus"]]


def test_separable_verb_is_rejoined(nlp):
    assert lemmas(nlp, ["Er fängt gerade an."]) == [["er", "anfangen", "gerade"]]


def test_names_numbers_and_punctuation_do_not_count(nlp):
    assert lemmas(nlp, ["Anna kommt um 8 Uhr!"]) == [["kommen", "um", "uhr"]]


@pytest.mark.parametrize(
    ("cue", "expected"),
    [
        ("Hast du Zeit?", ["haben", "du", "zeit"]),
        ("Nimm das Schwert!", ["nehmen", "der", "schwert"]),
        (
            "Hast du die Rosen im Wintergarten gegossen?",
            ["haben", "du", "der", "rose", "in", "wintergarten", "gießen"],
        ),
        ("Nach der Heirat ging sie.", ["nach", "der", "heirat", "gehen", "sie"]),
        ("Willst du mich heiraten?", ["wollen", "du", "sich", "heiraten"]),
    ],
)
def test_verbs_and_nouns_count_as_their_dictionary_form(nlp, cue, expected):
    assert lemmas(nlp, [cue]) == [expected]


# spaCy takes these for an adverb, a noun and a foreign word.
@pytest.mark.parametrize(
    ("cue", "expected"),
    [
        ("Komm jetzt!", ["kommen", "jetzt"]),
        ("Fahr langsam!", ["fahren", "langsam"]),
        ("Geh weg!", ["weggehen"]),
    ],
)
def test_a_finite_verb_or_command_counts_as_a_verb_whatever_spacy_sees(nlp, cue, expected):
    assert lemmas(nlp, [cue]) == [expected]


# HanTa gives "jed" for "jeden".
def test_other_words_keep_the_lemma_of_spacy(nlp):
    assert lemmas(nlp, ["Mir gefällt jeden Tag das kleine Haus."]) == [
        ["mir", "gefallen", "jeder", "tag", "der", "klein", "haus"]
    ]


def test_separated_particle_is_joined_to_the_dictionary_form(nlp):
    assert lemmas(nlp, ["Du siehst toll aus."]) == [["du", "aussehen", "toll"]]


@pytest.mark.parametrize("cue", ["Hahnbert kommt.", "Eder kommt.", "Sherlock kommt."])
def test_names_do_not_count(nlp, cue):
    assert lemmas(nlp, [cue]) == [["kommen"]]


# spaCy takes these verbs for names.
@pytest.mark.parametrize(
    ("cue", "expected"),
    [
        ("Brauchst du Hilfe?", ["brauchen", "du", "hilfe"]),
        ("Lies das!", ["lesen", "der"]),
    ],
)
def test_a_finite_verb_or_command_is_no_name(nlp, cue, expected):
    assert lemmas(nlp, [cue]) == [expected]


def test_repeated_words_count_every_time(nlp):
    assert lemmas(nlp, ["Wir gehen.", "Wir gehen."]) == [["wir", "gehen"], ["wir", "gehen"]]


def test_tokens_without_a_letter_do_not_count(nlp):
    assert lemmas(nlp, ["Ja - 100 % sicher, ♪"]) == [["ja", "sicher"]]


def test_counted_words_keep_how_they_are_written(nlp):
    assert forms(nlp, ["Hast du die Rosen im Wintergarten gegossen?"]) == [
        ["hast", "du", "die", "rosen", "im", "wintergarten", "gegossen"]
    ]


def test_rejoined_separable_verb_is_written_as_its_head_verb(nlp):
    assert forms(nlp, ["Er fängt gerade an."]) == [["er", "fängt", "gerade"]]


def test_fillers_and_exclamations_do_not_count(nlp):
    assert lemmas(nlp, ["Äh, hm, ich weiß nicht."]) == [["ich", "wissen", "nicht"]]


def test_interjections_do_not_count_whatever_their_tag(nlp):
    assert lemmas(nlp, ["Ähm, ach, hihi, uiuiui, aua!"]) == [[]]


@pytest.mark.parametrize("cue", ["Wie geht's?", "Wie geht’s?"])
def test_contracted_es_does_not_count(nlp, cue):
    assert forms(nlp, [cue]) == [["wie", "geht"]]


def test_contracted_es_is_removed_from_the_lemma(nlp):
    assert lemmas(nlp, ["Gibt's das?"]) == [["geben", "der"]]


def test_every_counted_word_has_a_lemma_and_a_form(nlp):
    cues = [
        "Wir gingen nach Hause.",
        "Er fängt gerade an.",
        "Anna kommt um 8 Uhr!",
        "Hast du die Rosen im Wintergarten gegossen?",
        "Ja - 100 % sicher, ♪",
    ]
    assert all(len(sentence.forms) == len(sentence.lemmas) for sentence in split(nlp, cues))
