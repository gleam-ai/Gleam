# Reconcile two CSV files locally

Run `gleam finance-local` from a terminal on the same computer. Open the printed loopback URL in a trusted browser. The port changes on each launch. Stop the listener with Ctrl+C.

1. Select one bank statement and one ledger. Use UTF-8 CSV with a header, a shared transaction reference, dates and signed decimal amounts. Check that both sides use the same currency, period and direction convention.
2. Confirm this pair, then start reconciliation. Both files go to the local process in one request. Changing a file requires a fresh confirmation. Identical SHA-256 digests are rejected even for renamed copies. After a failed attempt you can reopen the previous result, including its viewed rows, until you clear the page or replace it with another successful run.
3. Inspect the totals and each difference. The delta is ledger minus bank. The table shows dates and source record numbers, including the header as record 1. In a duplicate group the first record represents that side. Check the complete group in the original file.
4. Mark rows as viewed to track review progress. Viewing a row leaves the calculation unchanged. A downloaded JSON report includes the exact server response, input SHA-256 digests, run and workspace IDs, approval and completion events, and a separate list of viewed difference numbers with browser timestamps. The list uses one-based numbering. Prefer the decimal strings when reading totals in JavaScript.
5. Clear the page when finished. Store or delete downloaded reports yourself. Reports contain unmasked transaction references, dates and amounts. Check the download directory, backup policy and sync settings before saving.

A minimal input looks like this.

```csv
transaction_id,date,amount
EXAMPLE-01,2026-01-02,15.20
EXAMPLE-02,2026-01-03,-3.50
```

## Processing boundary

This command starts a separate HTTP listener on IPv4 loopback. It reuses Gleam's request guard, interactive safety gate, audit chain and reconciliation rules. It accepts only the bytes selected in the browser. The handler has no file path, workspace selector, proxy destination or tool dispatch parameter. The ordinary application and its existing finance tool keep their previous storage and network behaviour.

The private page sends only two base64 inputs and a confirmation to `POST /api/finance/local`. The request must use the current listener's token and host. A new launch has a new token. This command initializes no general agent, model clients, chat memory, MCP, shell, browser automation, update or feedback services. No model is needed. The only report download is a local browser operation. See [scope and retention limits](known-limits.md#finance-local).

## Verification

Run `go test ./internal/webui ./internal/tools/finance -run 'Test(LocalFinance|PrivateLedger)' -count=1`. The browser test uses Python Playwright and Chromium. From the repository root, build with `go build -o bin/gleam.exe ./cmd/gleam` and run `python scripts/test_finance_local.py --binary bin/gleam.exe`. It uses synthetic inputs and a temporary directory. Pass `--output DIR` to save desktop and narrow-screen screenshots of those fixtures.
