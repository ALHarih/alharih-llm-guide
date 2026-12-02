# ALHarih LLM API

Use an ALHarih inference key with scripts and OpenAI Chat Completions clients. This guide covers the API's verified interface and calls out where a client needs another protocol.

## Create a key

1. Sign in to ALHarih and open **Dashboard → LLM Manager**.
2. Create an API key with the `inference` scope. A `usage` key can read balance and usage but cannot generate responses.
3. Copy the key when shown and store it in a secret manager or environment variable. Do not commit it or put it in browser code or a distributed app.

```sh
export ALHARIH_API_KEY='YOUR_ALHARIH_INFERENCE_KEY'
```

If exposed, revoke the key in LLM Manager and create another.

## One-command setup

Run the guided setup, choose the agents you want to connect, select an available model, and choose whether ALHarih should become the default. The setup validates the key against `/models` before changing settings. It requires Node.js 18 or newer.

Linux/macOS (Bash or Zsh):

```sh
curl -fsSL https://raw.githubusercontent.com/ALHarih/alharih-llm-guide/main/setup.sh | bash
```

Windows PowerShell:

```powershell
irm https://raw.githubusercontent.com/ALHarih/alharih-llm-guide/main/setup.ps1 | iex
```

The setup prompts for an **inference** key without echoing it, fetches your available model list, and saves credentials in a per-user file with restricted permissions. Bash/Zsh and PowerShell load the shared environment in future terminal sessions. Never run these commands on a device you do not trust; inspect [setup.sh](./setup.sh), [setup.ps1](./setup.ps1), and [setup.mjs](./setup.mjs) first if you prefer.

OpenClaw and Hermes Agent can be configured automatically by the wizard. OpenClaw receives a file-backed secret reference; Hermes stores the key in its private `.env` and the endpoint in `config.yaml`. The wizard previews OpenClaw changes before asking whether to apply them. It preserves unrelated provider entries. Kilo Code and VS Code keep their own provider UIs and secret handling, so the wizard gives you the exact values to enter there. For Kilo, choose **OpenAI Compatible**; for VS Code, choose **Chat Completions**.

The wizard explains but does not configure clients whose wire protocol is not served by ALHarih yet: Claude Code requires Anthropic Messages, Codex CLI requires Responses, and Antigravity CLI requires Gemini-compatible requests. ALHarih currently serves Chat Completions. Do not point those clients at the ALHarih endpoint until the matching server adapters are available.

## API endpoints

| Purpose | Endpoint |
|---|---|
| Base URL | `https://alharih.com/api/llm/v1` |
| Chat Completions | `POST https://alharih.com/api/llm/v1/chat/completions` |
| Models | `GET https://alharih.com/api/llm/v1/models` |
| Usage | `GET https://alharih.com/api/llm/v1/usage?days=30` |
| Authentication | `Authorization: Bearer $ALHARIH_API_KEY` |
| Model | `claude-haiku-4-5-20251001` |

Check `/models` and the LLM Manager dashboard for current model access and price.

## Quick request

```sh
curl https://alharih.com/api/llm/v1/chat/completions \
  -H "Authorization: Bearer $ALHARIH_API_KEY" \
  -H 'Content-Type: application/json' \
  -d '{
    "model": "claude-haiku-4-5-20251001",
    "messages": [{"role":"user","content":"Explain a REST API in one sentence."}],
    "max_tokens": 128
  }'
```

For retries, send an `Idempotency-Key` and reuse it only for the exact same request. Successful responses include `choices[0].message`, token usage, and an `X-Request-Id` header.

## OpenAI SDK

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

The TypeScript OpenAI SDK uses the same base URL and `client.chat.completions.create(...)` method. Keep API keys in server-side code.

## Streaming

Set `stream: true` to receive server-sent events (SSE). The stream sends incremental Chat Completions chunks and ends with `[DONE]` after the final response has been validated and usage settled.

```sh
curl -N https://alharih.com/api/llm/v1/chat/completions \
  -H "Authorization: Bearer $ALHARIH_API_KEY" \
  -H 'Content-Type: application/json' \
  -d '{
    "model":"claude-haiku-4-5-20251001",
    "messages":[{"role":"user","content":"Count from one to five."}],
    "stream":true,
    "stream_options":{"include_usage":true},
    "max_tokens":128
  }'
```

If a stream ends with a `request_pending` error or without `[DONE]`, its final outcome is unconfirmed. Check usage before retrying; do not blindly resend a potentially charged request. A client disconnect does not cancel upstream processing immediately, so usage may still settle.

## Function tools

Send standard OpenAI `tools` definitions and optional `tool_choice`. ALHarih returns function calls in `choices[0].message.tool_calls` (or fragmented tool-call deltas when streaming). The API does **not** run tools, access the user's files, or execute shell commands. The client must validate arguments and permissions, obtain any needed approval, execute the tool, then send its result in a `tool` message with the matching `tool_call_id`.

Example request body:

```json
{
  "model": "claude-haiku-4-5-20251001",
  "messages": [{"role":"user","content":"What is 2 + 2? Use the calculator tool."}],
  "tools": [{
    "type":"function",
    "function": {
      "name":"calculator",
      "description":"Evaluate a basic arithmetic expression",
      "parameters":{"type":"object","properties":{"expression":{"type":"string"}},"required":["expression"],"additionalProperties":false}
    }
  }],
  "tool_choice":"auto",
  "max_tokens":256
}
```

Tool support depends on the configured upstream model gateway. The API validates returned tool names against the request and settles usage before releasing the terminal stream chunks. Always validate the returned arguments in your own application; syntactically valid JSON is not guaranteed.

## Limits and supported request shape

- OpenAI Chat Completions only. `GET /models`, `GET /usage`, and `POST /chat/completions` are supported.
- Model: `claude-haiku-4-5-20251001` (as returned by `/models`).
- Up to 128 messages and 128 function definitions. Roles supported: `system`, `developer`, `user`, `assistant`, and `tool`; message content must be text or `null` for an assistant tool-call message.
- Combined message text is limited to 128 KiB; the full request body is limited to 256 KiB. Each tool argument string is limited to 64 KiB.
- Up to 4096 output tokens; default is 1024. `max_tokens` and `max_completion_tokens` are aliases but cannot both be set.
- `temperature` range is 0–1; `top_p` is greater than 0 and up to 1; `stop` accepts one string or up to four strings.
- Function tools, `tool_choice`, `parallel_tool_calls`, streaming, and `stream_options.include_usage` are supported.
- Images, audio, files, JSON mode, and the OpenAI Responses API are not supported.

## Ready-made client setup

### Kilo Code

Run the guided setup and select **Kilo Code**, or open **Settings → Providers → Custom provider**, choose **OpenAI Compatible**, and use:

- Base URL: `https://alharih.com/api/llm/v1`
- API key: your ALHarih inference key
- Model ID: `claude-haiku-4-5-20251001`

Enable tool calling for agent mode. Kilo's interface and supported options can change; if it reports a parameter error, check whether it is sending an unsupported feature such as image input or JSON mode.

### OpenClaw

Select **OpenClaw** in the guided setup to preview and apply a file-backed provider entry, or add a custom provider to OpenClaw's config manually. Set streaming usage compatibility because this API supports `stream_options.include_usage`:

```json5
{
  secrets: {
    providers: {
      alharih_key: {
        source: "file",
        path: "/absolute/path/to/alharih-api-key",
        mode: "singleValue"
      }
    }
  },
  models: {
    mode: "merge",
    providers: {
      alharih: {
        baseUrl: "https://alharih.com/api/llm/v1",
        api: "openai-completions",
        apiKey: { source: "file", provider: "alharih_key", id: "value" },
        models: [{
          id: "claude-haiku-4-5-20251001",
          name: "ALHarih Haiku",
          reasoning: false,
          input: ["text"],
          cost: { input: 7, output: 35, cacheRead: 0, cacheWrite: 0 },
          maxTokens: 4096,
          compat: { supportsUsageInStreaming: true }
        }]
      }
    }
  }
}
```

The cost fields are per-million-token display values; confirm the current tariff in LLM Manager. Store the key file with owner-only permissions and keep it out of source control. Set this provider/model as the agent default using the model reference `alharih/claude-haiku-4-5-20251001` if it is not selected automatically.

### Hermes Agent

Select **Hermes Agent** in the guided setup to add a named OpenAI-compatible provider and store the key in Hermes' private `.env` file. The setup can optionally make it the default model. Hermes tools run on the Hermes client; ALHarih only returns requested tool calls.

### VS Code, Claude Code, Codex, and Antigravity

- **VS Code:** In **Chat: Manage Language Models → Add Models → Custom Endpoint**, select **Chat Completions**, then set the endpoint to `https://alharih.com/api/llm/v1` and the model ID above. Tool calling and streaming are supported by this API, but agent features still depend on the current VS Code client and account configuration.
- **Claude Code:** Not directly compatible; it expects Anthropic Messages. Changing its URL alone does not translate the protocol.
- **Codex CLI:** Not directly compatible as a custom provider; its documented custom provider uses the Responses API, which ALHarih does not expose.
- **Google Antigravity CLI:** It supports Gemini-compatible custom endpoints, but ALHarih currently exposes only Chat Completions. The guided setup therefore does not configure it.

An adapter can translate protocols, but its exact setup and tool-call behavior must be tested before relying on it. Do not paste an ALHarih key into third-party services unless you trust their key handling and data policies. See the official [VS Code custom endpoint guide](https://code.visualstudio.com/docs/agent-customization/model-providers), [OpenClaw custom providers](https://docs.openclaw.ai/gateway/config-tools/custom-providers), [Hermes custom providers](https://hermes-agent.nousresearch.com/docs/integrations/providers), [Kilo OpenAI-compatible provider guide](https://kilo.ai/docs/ai-providers/openai-compatible), and [Antigravity CLI key and endpoint settings](https://antigravity.google/docs/install?tab=cli).

## Billing, usage, and errors

Requests use the key owner's prepaid ALHarih AI credit. The listed rate is $7 per million input tokens and $35 per million output tokens; successful completed requests settle using provider-reported usage. Check current rates and available, held, and spent credit in LLM Manager.

```sh
curl 'https://alharih.com/api/llm/v1/usage?days=30' \
  -H "Authorization: Bearer $ALHARIH_API_KEY"
```

`days` can be `7`, `30`, or `90`.

| HTTP | Code | Suggested action |
|---:|---|---|
| 400 | `invalid_request` | Check model, roles, and supported fields. |
| 401 | `invalid_api_key` | Check that the key is active and copied correctly. |
| 402 | `insufficient_credit` | Add available credit to the account. |
| 403 | `insufficient_scope` | Use an `inference` key for chat requests. |
| 409 | `idempotency_conflict` / `request_already_processed` | Do not reuse the same idempotency key with a different request. |
| 413 | `input_too_large` | Reduce the request below the documented size limits. |
| 429 | `rate_limited` | Respect `Retry-After`. |
| 503 | `model_access_unavailable`, `request_pending`, or `api_unavailable` | Check model access and usage before retrying. Pending outcomes may still settle. |

Keep `X-Request-Id` when contacting support. Avoid logging API keys or unredacted prompts.

## Verification status

The API contract and streaming/tool-call handling have automated tests using synthetic OpenAI-compatible responses. A live production round-trip through the configured upstream model gateway has not been verified as part of this change; availability and behavior therefore depend on that gateway and model. The API does not provide a sandbox or execute client tools.

## Official client setup references

- [VS Code: Add model providers and local models](https://code.visualstudio.com/docs/agent-customization/model-providers)
- [Kilo Code: OpenAI-compatible provider](https://kilo.ai/docs/ai-providers/openai-compatible)
- [OpenClaw: Custom providers and base URLs](https://docs.openclaw.ai/gateway/config-tools/custom-providers)
- [Hermes Agent: Providers](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/integrations/providers.md)
- [Codex configuration reference](https://developers.openai.com/codex/config-reference)
- [Claude Code documentation](https://docs.anthropic.com/en/docs/claude-code/overview)
- [Google Antigravity CLI authentication](https://antigravity.google/docs/install)
