# Use the ALHarih LLM API

Public setup guide for using an ALHarih API key from scripts, applications, editors, and coding agents.

> **Compatibility note:** The current ALHarih endpoint supports non-streaming, text-only OpenAI Chat Completions. It does not currently accept tool/function definitions or return tool calls. It is suitable for direct prompts and coding Q&A in compatible clients. It is **not yet a drop-in backend for autonomous coding-agent modes** that need streaming, tool calling, or file/terminal actions. The compatibility notes below are explicit about this limit.

## 1. Create an API key

1. Sign in to your ALHarih account.
2. Open **Dashboard → LLM Manager** and create a key.
3. Choose the `inference` scope to send model requests. A `usage`-only key can read balance and usage but cannot generate responses.
4. Copy and save the key when it is shown. It cannot be viewed again later.

Store the key in a secret manager or environment variable. Do not commit it, paste it into project instructions, or put it in browser code or a public desktop/mobile app. If exposed, revoke it in LLM Manager and create another.

```sh
export ALHARIH_API_KEY='YOUR_ALHARIH_INFERENCE_KEY'
```

## 2. Endpoint details

| Setting | Value |
|---|---|
| API base URL | `https://alharih.com/api/llm/v1` |
| Chat endpoint | `POST https://alharih.com/api/llm/v1/chat/completions` |
| Models endpoint | `GET https://alharih.com/api/llm/v1/models` |
| Usage endpoint | `GET https://alharih.com/api/llm/v1/usage?days=30` |
| Authentication | `Authorization: Bearer $ALHARIH_API_KEY` |
| Model ID | `claude-haiku-4-5-20251001` |
| Request style | OpenAI Chat Completions, non-streaming |

Use the exact model ID returned by `/models`. Model IDs and pricing can change; check the models endpoint and your LLM Manager dashboard.

## 3. Verify the key with curl

```sh
curl https://alharih.com/api/llm/v1/models \
  -H "Authorization: Bearer $ALHARIH_API_KEY"
```

Try a text completion:

```sh
curl https://alharih.com/api/llm/v1/chat/completions \
  -H "Authorization: Bearer $ALHARIH_API_KEY" \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: alharih-guide-test-0001' \
  -d '{
    "model": "claude-haiku-4-5-20251001",
    "messages": [{"role": "user", "content": "Explain what a REST API is in one sentence."}],
    "stream": false,
    "max_tokens": 128
  }'
```

The `Idempotency-Key` is optional. Reuse it only for a retry of the **same** request. A successful response includes `choices[0].message.content`, token usage, and a request ID header.

## 4. OpenAI SDKs and compatible clients

The API is compatible with the **text-only subset** of OpenAI Chat Completions. For example, with the OpenAI Python SDK:

```sh
python -m pip install openai
```

```python
import os
from openai import OpenAI

client = OpenAI(
    api_key=os.environ["ALHARIH_API_KEY"],
    base_url="https://alharih.com/api/llm/v1",
)

result = client.chat.completions.create(
    model="claude-haiku-4-5-20251001",
    messages=[{"role": "user", "content": "Review this function for a likely bug: ..."}],
    max_tokens=512,
)
print(result.choices[0].message.content)
```

The TypeScript OpenAI SDK uses the same base URL, key, model ID, and `chat.completions.create(...)` method. Keep both SDK examples server-side; a key embedded in a web app or distributed client can be extracted.

### Supported request limits

- 1–40 messages. Roles are `system`, `user`, and `assistant`; every message's `content` must be a string.
- Combined message text is limited to 64 KiB.
- `stream` must be `false` or omitted.
- `max_tokens` or `max_completion_tokens` may be set (not both), from 1 to 4096; default is 1024.
- `temperature` supports 0–1; `top_p` supports values greater than 0 up to 1; `stop` accepts one string or up to four strings.
- Tools/function calling, image content, audio, files, JSON mode, and the Responses API are not supported by this endpoint.

### Billing and usage

Requests use the key owner's prepaid ALHarih AI credit. The current listed model rate is **$7 per million input tokens** and **$35 per million output tokens**; successful completed requests are settled using provider-reported token usage. Check current rates and balance in LLM Manager before running automated workloads.

```sh
curl 'https://alharih.com/api/llm/v1/usage?days=30' \
  -H "Authorization: Bearer $ALHARIH_API_KEY"
```

Supported `days` values are `7`, `30`, and `90`. The endpoint reports available, held, and spent credit, API request/error totals, and whether model access is available.

## 5. Coding agent and editor compatibility

A client being able to save a custom API key does not mean the API implements every feature that client needs. The current ALHarih endpoint only handles simple text messages and a final, non-streaming answer.

| Client | Current status with ALHarih API | Details |
|---|---|---|
| OpenAI SDKs, curl, custom scripts | **Works for text chat** | Use the base URL and model above. Your application must implement any surrounding workflow itself. |
| VS Code Chat / custom endpoint | **Text chat only** | VS Code's Custom Endpoint supports Chat Completions. Set `toolCalling` to `false`; agentic edit tools and coding actions are not supported by this API. BYOK configuration does not replace other Copilot features. |
| Kilo Code | **Not ready for coding-agent mode** | Kilo supports custom OpenAI-compatible endpoints, but its agent workflow depends on tool calling. ALHarih currently rejects `tools` and cannot execute agent tool cycles. A text-only chat integration may be possible only if the selected Kilo surface does not send tools. |
| OpenClaw | **Not ready for agent mode** | OpenClaw can configure custom OpenAI Chat Completions providers, but its agents need tool calls to act. ALHarih's current endpoint cannot return those calls. |
| Claude Code | **Not directly compatible** | Claude Code expects Anthropic's Messages API/protocol. ALHarih exposes OpenAI Chat Completions only. A URL override alone does not translate protocols; additionally, ALHarih does not currently support tool use. |
| Codex CLI | **Not ready for coding-agent mode** | Codex's agent workflow requires its supported model API and tool interaction. ALHarih currently exposes neither the Responses API nor tool calls. |
| Google Antigravity | **Not directly compatible** | Antigravity's documented custom endpoint setting is for Gemini-compatible endpoints, not this OpenAI Chat Completions API. |
| Hermes or another coding agent | **Depends on the client** | It can make simple text requests only if it supports a custom OpenAI Chat Completions base URL, disables streaming, and sends only string-content messages. If it relies on tool calls, streaming, images, or Responses/Messages/Gemini APIs, it is not compatible for agent mode today. |

A client can still call ALHarih for a separate text task (for example, explanation, planning, or review) while another provider powers its agent. Do not label that setup as ALHarih-powered autonomous coding: the actual file, terminal, browser, and MCP actions remain in the client/provider that performs them.

### VS Code Chat setup (text only)

In VS Code, open **Chat: Manage Language Models**, add a **Custom Endpoint**, and configure Chat Completions with:

- URL: `https://alharih.com/api/llm/v1/chat/completions`
- API key: enter it using VS Code's secure key prompt
- Model ID: `claude-haiku-4-5-20251001`
- Tool calling: off
- Streaming: off, if the current VS Code version exposes this setting

This is for chat responses only. VS Code agent workflows that require model tool calls are not supported by the current endpoint.

## 6. Errors and safe retries

| HTTP | Code | What to do |
|---:|---|---|
| 400 | `invalid_request` | Check model ID, message roles/content, and unsupported parameters. |
| 401 | `invalid_api_key` | Check that the key is active and correctly copied. |
| 402 | `insufficient_credit` | Add available credit to the account. |
| 403 | `insufficient_scope` | Use an `inference` key for chat requests. |
| 409 | `idempotency_conflict` / `request_already_processed` | Do not dispatch the same logical request again with a different payload under that key. |
| 413 | `input_too_large` | Reduce the combined message text below 64 KiB. |
| 429 | `rate_limited` | Respect `Retry-After`. |
| 503 | `model_access_unavailable`, `request_pending`, or `api_unavailable` | Check model access and usage status before retrying. A pending/unknown outcome must not be blindly resent. |

Keep the `X-Request-Id` response header when contacting support. Never log API keys or unredacted prompts in telemetry.

## 7. What is needed for full coding-agent support

Before ALHarih can be advertised as a direct provider for autonomous coding agents, the API needs a reviewed compatibility target and implementation for at least:

1. Tool/function definitions and tool-call responses, with safe multi-turn tool cycles.
2. Streaming Chat Completions (or an explicitly supported native protocol per client).
3. Capability discovery that accurately reports text, vision, tool, and context limits.
4. Client-by-client integration tests that verify tool use, cancellation, errors, usage settlement, and safe retries.

Until then, use this key for direct non-streaming text inference only.

## Official client setup references

Client setup changes over time; use the vendor docs for the latest UI and settings:

- [VS Code: Add model providers and local models](https://code.visualstudio.com/docs/agent-customization/model-providers)
- [Kilo Code: OpenAI-compatible provider](https://kilo.ai/docs/ai-providers/openai-compatible)
- [OpenClaw: Custom providers and base URLs](https://docs.openclaw.ai/gateway/config-tools/custom-providers)
- [Codex configuration reference](https://developers.openai.com/codex/config-reference)
- [Claude Code documentation](https://docs.anthropic.com/en/docs/claude-code/overview)
- [Google Antigravity CLI authentication](https://antigravity.google/docs/install)
