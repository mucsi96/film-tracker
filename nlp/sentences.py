"""Turns subtitle cues into German sentences.

A cue is a display unit: it may hold half a sentence or the ends and starts of two. Sound
descriptions and speaker labels are removed first, then the cue texts are joined so a sentence can run across cues, spaCy's German pipeline decides the sentence
boundaries (it knows abbreviations, ordinals and dates), and each sentence is mapped back to the
first and last cue it comes from. The same parse gives each sentence's counted words, as lemmas and
written forms.
"""

import re
from bisect import bisect_right
from collections.abc import Iterable, Iterator
from dataclasses import dataclass, field
from itertools import accumulate
from typing import NamedTuple

from spacy.language import Language
from spacy.tokens import Doc

import lemmas


@dataclass(frozen=True)
class Sentence:
    text: str
    first_cue: int
    last_cue: int
    # Left out of equality, so a sentence's boundaries can be compared without its counted words.
    lemmas: list[str] = field(default_factory=list, compare=False)
    # The written form of each counted word, parallel to `lemmas`.
    forms: list[str] = field(default_factory=list, compare=False)


# A piece of a cue's text, and the cue it comes from.
class _Piece(NamedTuple):
    cue: int
    text: str


_BRACKETED = re.compile(r"\[[^\]]*\]|\([^)]*\)")
_OPENER = re.compile(r"[\[(]")
_CLOSERS = {"[": "]", "(": ")"}
_ELLIPSIS_AT_END = re.compile(r"\s*(\.\.\.|…)$")
_ELLIPSIS_AT_START = re.compile(r"^(\.\.\.|…)\s*")
# A speaker dash at the start of a cue, or after the end of a sentence, starts a new speaker, whether
# a space follows it or not. A hyphen inside a word follows no sentence end, so it stays.
_SPEAKER_DASH = re.compile(r"(?:^|(?<=[.!?…])\s+)[-–]\s*")


def split(nlp: Language, cue_texts: list[str]) -> list[Sentence]:
    texts = map(_collapse, _without_brackets(cue_texts))
    chunks = list(_chunks(_without_continuation_ellipses(texts)))
    docs = nlp.pipe(" ".join(piece.text for piece in chunk) for chunk in chunks)
    return [
        sentence
        for chunk, doc in zip(chunks, docs)
        for sentence in _sentences(chunk, doc)
        if any(char.isalnum() for char in sentence.text)
    ]


def _collapse(text: str) -> str:
    return " ".join(text.split())


def _without_brackets(texts: Iterable[str]) -> Iterator[str]:
    """Removes sound descriptions and speaker labels: text in square brackets or parentheses.

    An opener without a closer removes the rest of its cue and, when the next cue has the closer,
    the next cue's text up to it. The carry stops after one cue, so a stray opener cannot swallow
    the film.
    """
    carried_closer = None
    for text in texts:
        if carried_closer is not None and carried_closer in text:
            text = text.split(carried_closer, 1)[1]
        text = _BRACKETED.sub(" ", text)
        opener = _OPENER.search(text)
        carried_closer = _CLOSERS[opener.group()] if opener else None
        yield text[: opener.start()] if opener else text


def _without_continuation_ellipses(texts: Iterable[str]) -> list[str]:
    """Removes an ellipsis ending a cue together with one starting the next: the sentence goes on."""
    result = list(texts)
    for index in range(len(result) - 1):
        if _ELLIPSIS_AT_END.search(result[index]) and _ELLIPSIS_AT_START.search(result[index + 1]):
            result[index] = _ELLIPSIS_AT_END.sub("", result[index])
            result[index + 1] = _ELLIPSIS_AT_START.sub("", result[index + 1])
    return result


def _chunks(texts: list[str]) -> Iterator[list[_Piece]]:
    """Groups the cue texts into runs that a speaker change never crosses.

    spaCy parses each run on its own, so a speaker change is always a sentence break.
    """
    chunk: list[_Piece] = []
    for cue, text in enumerate(texts):
        starts_with_speaker = _SPEAKER_DASH.match(text) is not None
        for index, part in enumerate(_SPEAKER_DASH.split(text)):
            if (index > 0 or starts_with_speaker) and chunk:
                yield chunk
                chunk = []
            if part:
                chunk.append(_Piece(cue, part))
    if chunk:
        yield chunk


def _sentences(chunk: list[_Piece], doc: Doc) -> Iterator[Sentence]:
    # Where each piece starts in the chunk's text, which joins the pieces with one space.
    starts = list(accumulate((len(piece.text) + 1 for piece in chunk[:-1]), initial=0))

    def cue_at(char: int) -> int:
        return chunk[bisect_right(starts, char) - 1].cue

    for sent in doc.sents:
        text = sent.text.strip()
        if text:
            first = sent.start_char + len(sent.text) - len(sent.text.lstrip())
            words = lemmas.counted(sent)
            yield Sentence(
                _collapse(text),
                cue_at(first),
                cue_at(first + len(text) - 1),
                [word.lemma for word in words],
                [word.form for word in words],
            )
