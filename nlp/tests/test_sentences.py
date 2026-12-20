import pytest
import spacy

from sentences import Sentence, split


@pytest.fixture(scope="module")
def nlp():
    return spacy.load("de_core_news_md")


def texts(sentences):
    return [sentence.text for sentence in sentences]


def test_sentence_spread_over_two_cues(nlp):
    cues = [
        "So schworen sie, das Königreich aus den Schatten heraus zu beschützen, behutsam",
        "und im Verborgenen.",
    ]

    assert split(nlp, cues) == [
        Sentence(
            "So schworen sie, das Königreich aus den Schatten heraus zu beschützen, "
            "behutsam und im Verborgenen.",
            first_cue=0,
            last_cue=1,
        )
    ]


def test_two_sentences_in_one_cue(nlp):
    assert split(nlp, ["Komm her! Wir müssen los."]) == [
        Sentence("Komm her!", first_cue=0, last_cue=0),
        Sentence("Wir müssen los.", first_cue=0, last_cue=0),
    ]


def test_cue_indexes_follow_the_sentences(nlp):
    cues = ["Ich bin müde.", "Gute Nacht. Schlaf", "gut."]

    assert split(nlp, cues) == [
        Sentence("Ich bin müde.", first_cue=0, last_cue=0),
        Sentence("Gute Nacht.", first_cue=1, last_cue=1),
        Sentence("Schlaf gut.", first_cue=1, last_cue=2),
    ]


@pytest.mark.parametrize(
    "cue",
    [
        "Dr. Müller kommt am 3. Mai, z. B. mit dem Zug.",
        "Frau Prof. Weber kommt gleich.",
        "Wir treffen uns in St. Moritz.",
        "Das ist Nr. 7 auf der Liste.",
        "Ich habe u. a. Brot gekauft.",
        "Das war d. h. ein Fehler.",
        "Wir brauchen Brot, Milch usw. für das Frühstück.",
        "Das ist bzw. war mein Bruder.",
        "Herr Schmidt hat ca. drei Stunden gewartet.",
    ],
)
def test_abbreviations_do_not_end_a_sentence(nlp, cue):
    assert texts(split(nlp, [cue])) == [cue]


@pytest.mark.parametrize(
    "cue",
    [
        "Er wurde am 1. Januar geboren.",
        "Sie ist zum 2. Mal hier.",
        "Ludwig der 14. war ein König.",
    ],
)
def test_ordinals_do_not_end_a_sentence(nlp, cue):
    assert texts(split(nlp, [cue])) == [cue]


@pytest.mark.parametrize(
    "cue",
    [
        "Am 24.12.2025 feiern wir Weihnachten.",
        "Der Zug fährt um 17.30 Uhr ab.",
    ],
)
def test_dates_and_times_do_not_end_a_sentence(nlp, cue):
    assert texts(split(nlp, [cue])) == [cue]


def test_dialogue_cue_with_speaker_dashes(nlp):
    assert split(nlp, ["- Wo warst du? - Bei Anna."]) == [
        Sentence("Wo warst du?", first_cue=0, last_cue=0),
        Sentence("Bei Anna.", first_cue=0, last_cue=0),
    ]


def test_speaker_dashes_without_a_space(nlp):
    assert split(nlp, ["-Guten Morgen. -Morgen, Eder."]) == [
        Sentence("Guten Morgen.", first_cue=0, last_cue=0),
        Sentence("Morgen, Eder.", first_cue=0, last_cue=0),
    ]


def test_hyphen_inside_a_word(nlp):
    assert texts(split(nlp, ["Du bist kein Glitzer-Eichhörnchen."])) == [
        "Du bist kein Glitzer-Eichhörnchen."
    ]


def test_en_dash_speaker_and_speaker_at_the_start_of_a_cue(nlp):
    assert texts(split(nlp, ["Kommst du mit", "– Nein, ich bleibe hier."])) == [
        "Kommst du mit",
        "Nein, ich bleibe hier.",
    ]


def test_dash_inside_a_sentence_is_kept(nlp):
    assert texts(split(nlp, ["Er kam - leider - viel zu spät."])) == [
        "Er kam - leider - viel zu spät."
    ]


@pytest.mark.parametrize(
    "cues",
    [
        ["Ich wollte dir sagen...", "...dass ich gehe."],
        ["Ich wollte dir sagen…", "…dass ich gehe."],
    ],
)
def test_sentence_continued_with_an_ellipsis(nlp, cues):
    assert split(nlp, cues) == [
        Sentence("Ich wollte dir sagen dass ich gehe.", first_cue=0, last_cue=1)
    ]


def test_ellipsis_without_a_continuation_is_kept(nlp):
    assert texts(split(nlp, ["Ich weiß nicht...", "Vielleicht morgen."])) == [
        "Ich weiß nicht...",
        "Vielleicht morgen.",
    ]


def test_description_before_speech(nlp):
    assert split(nlp, ["[Musik] Amalie, ich warte noch auf Ihre Kolumne."]) == [
        Sentence("Amalie, ich warte noch auf Ihre Kolumne.", first_cue=0, last_cue=0)
    ]


def test_speaker_label(nlp):
    assert split(nlp, ["(Eder) Pumuckl, komm her!"]) == [
        Sentence("Pumuckl, komm her!", first_cue=0, last_cue=0)
    ]


def test_description_over_two_cues(nlp):
    assert split(nlp, ["[Hund winselt", "bellt] Ruhig, Marty."]) == [
        Sentence("Ruhig, Marty.", first_cue=1, last_cue=1)
    ]


def test_cue_with_only_a_description(nlp):
    assert split(nlp, ["[Musik]", "Hallo!"]) == [Sentence("Hallo!", first_cue=1, last_cue=1)]


def test_unclosed_bracket_is_carried_into_the_next_cue_only(nlp):
    assert texts(split(nlp, ["Ich komme gleich. (Er lacht", "Wir gehen.", "Gut) Danke."])) == [
        "Ich komme gleich.",
        "Wir gehen.",
        "Gut) Danke.",
    ]


def test_whitespace_is_collapsed(nlp):
    assert texts(split(nlp, ["  Wir   müssen\tlos.  "])) == ["Wir müssen los."]


def test_sentences_without_letters_or_digits_are_dropped(nlp):
    assert split(nlp, ["♪ ♪", "...", "Hallo!"]) == [Sentence("Hallo!", first_cue=2, last_cue=2)]


def test_no_cues_give_no_sentences(nlp):
    assert split(nlp, []) == []
