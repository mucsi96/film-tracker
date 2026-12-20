"""Picks the words of a sentence that count towards a film's language level.

Every content and function word counts once per occurrence. Names, numbers, punctuation, symbols,
interjections and tokens without a letter do not. spaCy tags most fillers ("äh", "hm") as other parts
of speech, so a fixed set of interjections is left out whatever its tag. A separable verb whose particle
stands apart ("fängt ... an") counts once, as the whole verb ("anfangen"), at the verb's position. A
contracted "es" does not count: "geht's" counts as "geht", and an "’s" that spaCy splits off as its own
token not at all. Each counted word is its lowercase lemma and its lowercase written form; a rejoined
separable verb is written as its head verb ("fängt").
"""

from collections.abc import Iterable
from typing import NamedTuple

from spacy.tokens import Token

_NOT_COUNTED = {"PROPN", "NUM", "PUNCT", "SYM", "SPACE", "X", "INTJ"}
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


def counted(tokens: Iterable[Token]) -> list[Word]:
    return [
        Word(_without_es(_lemma(token).lower()), _without_es(token.text.lower()))
        for token in tokens
        if _counts(token)
    ]


def _counts(token: Token) -> bool:
    text = token.text.lower()
    return (
        token.pos_ not in _NOT_COUNTED
        and text not in _INTERJECTIONS
        and token.dep_ != _SEPARATED_PARTICLE
        and any(char.isalpha() for char in _without_es(text))
    )


def _without_es(text: str) -> str:
    for suffix in _CONTRACTED_ES:
        text = text.removesuffix(suffix)
    return text


def _lemma(token: Token) -> str:
    particles = [child.text for child in token.children if child.dep_ == _SEPARATED_PARTICLE]
    return "".join(particles) + token.lemma_
