# Check native tool calls

Run `gleam doctor --check-model-tools --json` after checking your primary model and account. A provider may bill up to three requests. Ordinary `doctor` skips this check.

Gleam sends a fixed prompt and an in-memory lookup schema. It checks two linked integer lookups, distinct call IDs and a final JSON answer. No agent tools, scheduled jobs or MCP connections run during the check.

Remote endpoints require HTTPS and a configured key. Loopback allows a blank key and skips the model proxy. The check has a 30-second deadline, allows 512 output tokens per turn and stops without retries or redirects.

- Exit 0 confirms this non-streaming example only. Streaming and agent execution need separate tests.
- On failure inspect `kind`, `message` and `http_status` if present. Mock mode returns `unavailable` without a request.
- Compare `calls` (validated lookups) and `usage_reports` with `requests` (HTTP attempts). Token totals are partial when usage is missing.

Offline tests for all three protocols use `go test ./internal/llm ./cmd/gleam -run 'Test(ToolCheck|DoctorToolCheck)' -count=1`.
