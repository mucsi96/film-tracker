"""The NLP service: German language processing for the Film Tracker API, reachable only in-cluster."""

import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import asdict

import spacy
from fastapi import FastAPI
from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel

import sentences


class _CamelCase(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class SentencesRequest(_CamelCase):
    cues: list[str]


class SentenceOut(_CamelCase):
    text: str
    first_cue: int
    last_cue: int
    lemmas: list[str]
    forms: list[str]


class SentencesResponse(_CamelCase):
    sentences: list[SentenceOut]


@asynccontextmanager
async def _lifespan(app: FastAPI) -> AsyncIterator[None]:
    # Loaded once before the first request, so /healthz answers only when the model is ready.
    app.state.nlp = spacy.load("de_core_news_md")
    yield


app = FastAPI(lifespan=_lifespan, docs_url=None, redoc_url=None, openapi_url=None)


@app.get("/healthz")
def healthz() -> dict[str, str]:
    return {"status": "ok"}


# A plain `def`, so FastAPI runs the CPU-bound parsing in its thread pool.
@app.post("/sentences")
def split_sentences(request: SentencesRequest) -> SentencesResponse:
    return SentencesResponse(
        sentences=[
            SentenceOut(**asdict(sentence))
            for sentence in sentences.split(app.state.nlp, request.cues)
        ]
    )


if __name__ == "__main__":
    import uvicorn

    # The python-app chart sets PORT; 8080 is the chart's default.
    uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("PORT", "8080")))
