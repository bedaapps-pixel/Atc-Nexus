"""The one place that speaks with the provider. Only the assistant's own container has a key (compose.yaml), and nothing
here writes it, or what was asked, into a log.

Nothing that names the plant or a person is sent beside the words themselves: no user, no metadata. No second model of
the provider steps in where the first declines (`fallbacks`): the same question would go out twice.
"""

from __future__ import annotations

import os
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any, Protocol

from .money import PRICES, Used

MODEL = "claude-sonnet-5-6"
EFFORT = "medium"
TOKENS_MOST = 12_000  # of one answer, its thinking in it
WAIT_MOST = 120.0  # seconds
TRIES = 3


class Away(Exception):
    """The provider did not answer. `why`: `away`, for a while; `key` or `credit`: until somebody puts it right."""

    def __init__(self, why: str):
        super().__init__(why)
        self.why = why


@dataclass(frozen=True, slots=True)
class Reply:
    content: list[dict[str, Any]]  # as it came: it goes back unchanged with the next question
    stop: str
    used: Used

    @property
    def text(self) -> str:
        return "\n\n".join(x["text"] for x in self.content if x["type"] == "text").strip()

    @property
    def calls(self) -> list[dict[str, Any]]:
        return [x for x in self.content if x["type"] == "tool_use"]


def _why(status: int, said: str) -> str:
    if status in (401, 403):
        return "key"
    # The balance is used up, or the limit that the owner set at the provider itself.
    if status == 402 or (status == 400 and any(x in said.lower() for x in ("credit balance", "usage limit"))):
        return "credit"
    return "away" if status in (408, 409, 429) or status >= 500 else ""


class Provider(Protocol):
    model: str

    def say(self, system: str, tools: Sequence[dict[str, Any]], messages: Sequence[dict[str, Any]]) -> Reply: ...

    def read(self, system: str, said: str, schema: Mapping[str, Any]) -> Reply: ...


def key() -> str:
    return os.environ.get("NEXUS_AI_KEY", "").strip()


def chosen_model() -> str:
    model = os.environ.get("NEXUS_AI_MODEL", "").strip() or MODEL
    if model not in PRICES:
        raise ValueError(f"Nexus knows no price of “{model}”. It knows: {', '.join(PRICES)}.")
    return model


class Claude:
    def __init__(self, secret: str, model: str = MODEL):
        import anthropic  # the application itself never needs it

        self._of, self.model = anthropic, model
        self._client = anthropic.Anthropic(api_key=secret, timeout=WAIT_MOST, max_retries=TRIES)

    def say(self, system: str, tools: Sequence[dict[str, Any]], messages: Sequence[dict[str, Any]]) -> Reply:
        return self._sent(
            system=[{"type": "text", "text": system, "cache_control": {"type": "ephemeral"}}],
            tools=[*tools],
            messages=[*messages],
            output_config={"effort": EFFORT},
            cache_control={"type": "ephemeral"},
        )

    def read(self, system: str, said: str, schema: Mapping[str, Any]) -> Reply:
        """One question without tools, whose answer has a fixed form."""
        return self._sent(
            system=system,
            messages=[{"role": "user", "content": said}],
            output_config={"effort": EFFORT, "format": {"type": "json_schema", "schema": schema}},
        )

    def _sent(self, **asked: Any) -> Reply:
        of = self._of
        try:
            said = self._client.messages.create(model=self.model, max_tokens=TOKENS_MOST, **asked)
        except of.APIConnectionError:  # a time-out is one too
            raise Away("away") from None
        except of.APIStatusError as e:
            if why := _why(e.status_code, str(e)):
                raise Away(why) from None
            raise  # the question itself was not taken: that is ours to repair
        u = said.usage
        used = Used(u.input_tokens, u.output_tokens, u.cache_creation_input_tokens or 0, u.cache_read_input_tokens or 0)
        return Reply([x.to_dict(mode="json") for x in said.content], said.stop_reason or "", used)

    def tried(self) -> None:
        """Whether the key is taken, for nothing: the list of the models costs nothing."""
        of = self._of
        try:
            self._client.models.retrieve(self.model)
        except of.APIConnectionError:
            raise Away("away") from None
        except of.APIStatusError as e:
            raise Away(_why(e.status_code, str(e)) or "key") from None
