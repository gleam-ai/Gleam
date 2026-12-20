# Gleam 0.0.48

Compare a bank statement with a ledger on your own computer. This release also reports interrupted model responses more clearly and improves conversation search, retries and transfers.

## Try bank reconciliation with sample files

1. Download the CLI for your platform. Run `gleam finance-local` using the name of the downloaded binary. For example, in PowerShell run `.\gleam-windows-amd64.exe finance-local`.
2. Open the loopback address printed in the terminal. Select **财务工作台** and try the included synthetic files. No model, account or API key is required.
3. Check source rows and differences. Save the review JSON and both original files to resume later. Export HTML for reading or CSV for individual entries. Stop the local server with Ctrl+C.

The preview supports CSV and XLSX. It pairs unique references when the required fields agree and leaves ambiguous entries for manual review. Reports can contain source data in plain text. Use synthetic data for evaluation. Testing with finance professionals is still pending. The separate Finance Pilot Windows installer remains internal.

[Reconciliation guide](https://github.com/gleam-ai/Gleam/blob/v0.0.48/docs/finance-local.md) · [中文试用说明](https://github.com/gleam-ai/Gleam/blob/v0.0.48/docs/finance-pilot.zh-CN.md)

## Other changes

- Model connections report incomplete streams and provide more useful diagnostics. An optional tool check exercises multi-turn calls and may incur provider charges.
- Conversation search can match terms across messages. Retrying a turn preserves context. Transfers retain backups and report incomplete results.
- CSV totals and source references are more consistent across finance tools. Switching languages keeps selected files in the local desk and asks for confirmation again.

## Downloads

- **Windows x64 desktop** — `Gleam-Setup.exe` includes the engine, Node and uv. The installer is unsigned. Verify the source and digest before installing and follow your device policy.
- **CLI** — Windows x64, Linux x64, macOS Intel and Apple Silicon. Match the binary to your system. The macOS binaries are not notarized.
- **Verification** — `CHECKSUMS-v0.0.48.txt` lists SHA-256 values for the four CLI binaries. The Windows updater uses `latest.yml` and the installer blockmap.

[Full changes since 0.0.47](https://github.com/gleam-ai/Gleam/compare/v0.0.47...v0.0.48)
