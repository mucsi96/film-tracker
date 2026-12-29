"""Picks the words of a sentence that count towards a film's language level.

Every content and function word counts once per occurrence. Names, numbers, punctuation, symbols,
interjections and tokens without a letter do not. spaCy tags most fillers ("äh", "hm") as other parts
of speech, so a fixed set of interjections is left out whatever its tag. A separable verb whose particle
stands apart ("fängt ... an") counts once, as the whole verb ("anfangen"), at the verb's position. A
contracted "es" does not count: "geht's" counts as "gehen", and an "’s" that spaCy splits off as its own
token not at all. Each counted word is its lowercase lemma and its lowercase written form; a rejoined
separable verb is written as its head verb ("fängt").

spaCy's model is trained on news, which has few second persons and commands: it leaves "hast" and "nimm"
as they are and takes "Brauchst" for a name. HanTa works from the parts of a word, so it gives the lemma
of verbs and nouns, and its finite verbs and commands overrule spaCy's tag. spaCy is better with the
other words, such as pronouns and articles.
"""

from collections.abc import Iterable
from typing import NamedTuple

from HanTa.HanoverTagger import HanoverTagger
from spacy.tokens import Token

# Loaded once, on import. Tagging does not change it, so requests can share it.
_HANTA = HanoverTagger("morphmodel_ger.pgz")
_HANTA_NAME = "NE"
_HANTA_FINITE_OR_COMMAND = {"VV(FIN)", "VA(FIN)", "VM(FIN)", "VV(IMP)", "VA(IMP)"}

_VERB = {"VERB", "AUX"}
_NEVER_COUNTED = {"NUM", "PUNCT", "SYM", "SPACE", "INTJ"}
# Fillers, exclamations and greetings that are only ever interjections, compared lowercase.
_INTERJECTIONS = {
    "ach", "ah", "aha", "äh", "ähm", "au", "aua", "autsch", "boah", "ey", "haha", "hallo", "he",
    "hehe", "hey", "hihi", "hm", "hmm", "hmhm", "huch", "hui", "igitt", "juhu", "mhm", "na", "oh",
    "oho", "oje", "öh", "öhm", "pfui", "pst", "psst", "tschüss", "uh", "ui", "uiuiui", "ups", "wow",
}  # fmt: skip
# The dependency label of a separable verb's particle in spaCy's German (TIGER) pipelines.
_SEPARATED_PARTICLE = "svp"
_CONTRACTED_ES = ("'s", "’s")


class Word(NamedTuple):
    lemma: str
    form: str


class _Tagged(NamedTuple):
    token: Token
    hanta_lemma: str
    hanta_tag: str

    @property
    def is_finite_or_command(self) -> bool:
        return self.hanta_tag in _HANTA_FINITE_OR_COMMAND


def counted(tokens: Iterable[Token]) -> list[Word]:
    return [
        Word(_without_es(_lemma(word).lower()), _without_es(word.token.text.lower()))
        for word in _tagged(list(tokens))
        if _counts(word)
    ]


def _tagged(tokens: list[Token]) -> list[_Tagged]:
    tags = _HANTA.tag_sent([token.text for token in tokens])
    return [_Tagged(token, lemma, tag) for token, (_, lemma, tag) in zip(tokens, tags)]


def _counts(word: _Tagged) -> bool:
    token = word.token
    text = token.text.lower()
    return (
        token.pos_ not in _NEVER_COUNTED
        and not _is_name_or_foreign(word)
        and text not in _INTERJECTIONS
        and token.dep_ != _SEPARATED_PARTICLE
        and any(char.isalpha() for char in _without_es(text))
    )


def _is_name_or_foreign(word: _Tagged) -> bool:
    if word.is_finite_or_command:
        return False
    pos = word.token.pos_
    return pos in {"PROPN", "X"} or (word.hanta_tag == _HANTA_NAME and pos not in _VERB)


def _without_es(text: str) -> str:
    for suffix in _CONTRACTED_ES:
        text = text.removesuffix(suffix)
    return text


def _lemma(word: _Tagged) -> str:
    token = word.token
    particles = [child.text for child in token.children if child.dep_ == _SEPARATED_PARTICLE]
    from_hanta = word.is_finite_or_command or token.pos_ in _VERB or token.pos_ == "NOUN"
    return "".join(particles) + (word.hanta_lemma if from_hanta else token.lemma_)
