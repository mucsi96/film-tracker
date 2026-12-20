"""Picks the words of a sentence that count towards a film's language level.

Every content and function word counts once per occurrence. Names, numbers, punctuation, symbols and
tokens without a letter do not. A separable verb whose particle stands apart ("fängt ... an") counts
once, as the whole verb ("anfangen"), at the verb's position. Each counted word is its lowercase lemma
and its lowercase written form; a rejoined separable verb is written as its head verb ("fängt").
"""

from collections.abc import Iterable
from typing import NamedTuple

from spacy.tokens import Token

_NOT_COUNTED = {"PROPN", "NUM", "PUNCT", "SYM", "SPACE", "X"}
# The dependency label of a separable verb's particle in spaCy's German (TIGER) pipelines.
_SEPARATED_PARTICLE = "svp"


class Word(NamedTuple):
    lemma: str
    form: str


def counted(tokens: Iterable[Token]) -> list[Word]:
    return [Word(_lemma(token).lower(), token.text.lower()) for token in tokens if _counts(token)]


def _counts(token: Token) -> bool:
    return (
        token.pos_ not in _NOT_COUNTED
        and token.dep_ != _SEPARATED_PARTICLE
        and any(char.isalpha() for char in token.text)
    )


def _lemma(token: Token) -> str:
    particles = [child.text for child in token.children if child.dep_ == _SEPARATED_PARTICLE]
    return "".join(particles) + token.lemma_
