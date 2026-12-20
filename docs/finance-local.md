# Reconcile a bank statement and a ledger locally

Finance Pilot is an internal workflow for comparing one bank statement with one ledger. Checks with synthetic inputs cover file import, rule-based matching, human review, recovery and export. Finance staff have yet to evaluate it. The public CLI now includes the local desk for evaluation with synthetic data. The dedicated Windows pilot installer remains internal.

For the guided desk, open `/pilot` on the same listener. See the [中文试点指南](finance-pilot.zh-CN.md) for paired sample files, mapping, review and recovery. The steps below describe the compact CSV page at `/`.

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

## Review a pair with different layouts

Open **逐笔复核** from the local page or visit `/review` on the same listener. This view uses `POST /api/finance/review` with the same guard, single-task slot and gate as the original local command.

1. Choose two CSV or values-only XLSX files. For CSV, use UTF-8 or explicitly select GBK or GB18030. Set the physical header row if an export starts with a title. For Excel, read the worksheet names, choose the worksheet on each side and confirm again. Previewing up to three unmasked rows requires a separate opt-in.
   Keep identifiers as text. For numeric dates select the whole-day Excel date option only after checking the preview against the source. Formula cells and external links are rejected across the entire workbook. Use a separate values-only copy. See [import limits](known-limits.md#finance-local).
2. Map date, amount and optional common reference, currency, counterparty and memo independently. For signed amounts, positive means inflow. For direction labels supply the two actual strings. For income/expense or debit/credit select which column represents inflow and which represents outflow on each side. Verify the period and currency yourself.
3. Inspect the original lines and amounts before confirming a candidate. Use J and K to move between records and Ctrl+K to search. Choose All records, Confirmed or Automatic to find a pair by the reference, date or source line on either side. Each pair appears once. A unique shared reference, exact date and signed cents are required for automatic pairing. A missing reference can produce candidates. Matching a counterparty or memo is only a hint. Conflicts and differences require separate review. Invalid rows are visible and excluded from the displayed totals.
4. Rejecting a pair keeps its other candidates available. Recording an unmatched row closes it without changing amounts. Undo appends a correction to the decision sequence. Remapping starts a new review. Save any needed results first.
5. Save the readable HTML report or the complete JSON for replay. Both contain unmasked financial information. To verify JSON, select the original two files, apply the same mapping, open the report view and select the saved JSON. The program recomputes the results and replays the decisions, then checks the returned report against that file. A change to a source byte, mapping or reported total prevents a successful verification.
6. To resume after closing the page, start a fresh review using the original files and the same mapping. Open the report view before making any manual decision. Select a trusted JSON report, choose **验算并恢复** (Verify and resume) and confirm. Only a successful replay with a matching report can restore the decisions. A cancelled or failed replay leaves the new review unchanged. Verification alone never imports progress. Save a fresh JSON after making further decisions.

Each operation resubmits only the two inputs, their mapping, a source identifier and the applicable decision history to the local listener. Clearing or closing the page discards the working state. See [review limits](known-limits.md#finance-local).

## Verification

Run `go test ./internal/webui ./internal/tools/finance -run 'Test(LocalFinance|PrivateLedger)' -count=1`. The browser test uses Python Playwright and Chromium. From the repository root, build with `go build -o bin/gleam.exe ./cmd/gleam` and run `python scripts/test_finance_local.py --binary bin/gleam.exe`. It uses synthetic inputs and a temporary directory. Pass `--output DIR` to save desktop and narrow-screen screenshots of those fixtures. Use `python scripts/test_finance_review.py --binary bin/gleam.exe` for the mapped review, offline report and replay checks. Its optional output folder also contains synthetic CSV and report samples.

The review page can export a record CSV after recomputing the current decision log and checking the report digest. It includes both sides, source rows, signed values, state and peer records. Invalid amounts stay blank. CSV references starting with a formula marker or apostrophe receive one extra apostrophe. Use the original JSON for exact values and resuming a review.
