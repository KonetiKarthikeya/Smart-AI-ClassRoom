import json
import time

from google import genai
from google.genai import types

from app.config import GOOGLE_API_KEY, AI_MODEL


# Keep retries bounded: retry the configured Gemini model once after a short
# cooldown, then try the secondary Gemini model once.
REQUEST_TIMEOUT_MS = 35_000
RETRY_WAIT_SECONDS = 5
FALLBACK_MODEL = "gemini-2.5-flash"


_client = None


def get_client():
    global _client

    if _client is None:
        if not GOOGLE_API_KEY:
            raise RuntimeError(
                "GOOGLE_API_KEY is missing. "
                "Please add GOOGLE_API_KEY to ai-service/.env"
            )

        _client = genai.Client(
            api_key=GOOGLE_API_KEY,
            http_options=types.HttpOptions(
                timeout=REQUEST_TIMEOUT_MS,
                retry_options=types.HttpRetryOptions(
                    attempts=1,
                    http_status_codes=[408, 429, 500, 502, 503, 504],
                ),
            ),
        )

        print(f"[LLM] Gemini model: {AI_MODEL}")

    return _client


def _generate_content(client, contents, config=None):
    """Try Gemini again after a brief wait, then try its secondary model."""
    request = {"contents": contents}
    if config is not None:
        request["config"] = config

    try:
        return client.models.generate_content(model=AI_MODEL, **request), AI_MODEL
    except Exception as first_error:
        message = str(first_error).lower()
        transient = any(
            marker in message
            for marker in ("408", "429", "500", "502", "503", "504", "unavailable", "resource_exhausted", "timeout", "timed out")
        )
        if not transient:
            raise

        print(
            f"[LLM] Gemini API error occurred while calling {AI_MODEL}: "
            f"{first_error}. Retrying Gemini in {RETRY_WAIT_SECONDS}s.",
            flush=True,
        )
        time.sleep(RETRY_WAIT_SECONDS)

        try:
            return client.models.generate_content(model=AI_MODEL, **request), AI_MODEL
        except Exception as retry_error:
            print(
                f"[LLM] Gemini retry failed: {retry_error}. "
                f"Trying Gemini fallback {FALLBACK_MODEL}.",
                flush=True,
            )
            try:
                return client.models.generate_content(model=FALLBACK_MODEL, **request), FALLBACK_MODEL
            except Exception as fallback_error:
                raise RuntimeError(
                    f"Gemini generation failed on {AI_MODEL} after a retry and on "
                    f"{FALLBACK_MODEL}. Please retry shortly."
                ) from fallback_error


def generate_json(prompt, schema, count=20, media_parts=None):
    client = get_client()

    config = types.GenerateContentConfig(
        response_mime_type="application/json",
        response_json_schema=schema,
        max_output_tokens=max(2048, count * 220),
    )

    # thinking_level is supported by current google-genai releases. Keep the
    # service compatible with older installed environments until dependencies
    # are refreshed from requirements.txt.
    if "thinking_level" in types.ThinkingConfig.model_fields:
        config.thinking_config = types.ThinkingConfig(
            thinking_level="low"
        )

    started = time.perf_counter()
    contents = [prompt, *media_parts] if media_parts else prompt
    response, used_model = _generate_content(client, contents, config)
    print(
        f"[LLM] JSON generation finished in {time.perf_counter() - started:.1f}s "
        f"(model={used_model}, input_chars={len(prompt)})"
    )

    text = (response.text or "").strip()

    if not text:
        raise RuntimeError(
            "Gemini returned an empty response."
        )

    # Remove Markdown JSON fences if Gemini happens to return them.
    if text.startswith("```json"):
        text = text[7:]

    if text.startswith("```"):
        text = text[3:]

    if text.endswith("```"):
        text = text[:-3]

    text = text.strip()

    try:
        return json.loads(text)
    except json.JSONDecodeError as exc:
        raise RuntimeError(
            f"Gemini returned invalid JSON: {text[:1000]}"
        ) from exc


def generate_text(prompt):
    client = get_client()

    started = time.perf_counter()
    response, used_model = _generate_content(client, prompt)
    print(
        f"[LLM] Text generation finished in {time.perf_counter() - started:.1f}s "
        f"(model={used_model}, input_chars={len(prompt)})"
    )

    text = (response.text or "").strip()

    if not text:
        raise RuntimeError(
            "Gemini returned an empty response."
        )

    return text
