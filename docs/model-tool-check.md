# Check a model's native tool calling

Use `gleam doctor --check-model-tools --json` to run a standalone check against the **configured primary model**. Review the selected account and endpoint first. A remote provider can bill up to three requests. The ordinary `gleam doctor` command does not run this check.

The check sends a fixed prompt and a single in-memory lookup schema. The first reply must request a lookup of the integer 7. The next reply must use the first result as the new key. The last must return the second result as a JSON object. Gleam verifies the argument shape, both call IDs, results and final value. The model cannot choose a registered tool. This check starts neither scheduled jobs nor MCP connections.

The check uses the configured provider protocol, credential and proxy settings. Loopback endpoints can run without a key and bypass the model proxy. Remote endpoints require HTTPS and a configured key. Each request allows at most 512 output tokens. The check has a 30-second total deadline and stops at the first error without retry or redirect.

## Interpret the result

- Exit 0 means the endpoint completed the two lookups and returned the expected answer. It does not certify arbitrary schemas, streaming tools, file access, or the agent's planning strategy.
- The JSON report counts HTTP attempts in `requests`, validated calls in `calls`, and usable token reports in `usage_reports`. When fewer reports than attempts are available, token totals are partial. Check the provider's invoice for actual charges.
- A nonzero exit signals a failed or unavailable check. Inspect `kind`, `message`, and the optional `http_status`. A missing tool call can reflect model behavior, configuration, or the output limit. It cannot by itself establish a lack of provider support.
- With `--mock-llm` this check reports `unavailable` and sends no request. To exercise all three wire formats offline with local HTTP fixtures, run `go test ./internal/llm ./cmd/gleam -run 'Test(ToolCheck|DoctorToolCheck)' -count=1`.
