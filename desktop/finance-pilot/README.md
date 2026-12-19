# Finance Pilot for Windows

This internal target opens the [finance desk](../../docs/finance-pilot.zh-CN.md). The normal desktop entry point is unchanged. The isolated window uses an in-memory Chromium session. A single local sidecar exits on parent pipe EOF. The only diagnostic is a user-confirmed model-list request to one of two literal loopback destinations, independent of the renderer and its files. A model count does not verify inference.

Use a clean Windows x64 checkout and a new staging root outside the repository. Set `$out` to that absolute root and `$build` to the next approved internal finance sequence. Install the pinned desktop build tools with `npm --prefix desktop ci`. Build the engine before generating artifacts in the checkout.

```powershell
$env:CGO_ENABLED = "0"
go build -buildvcs=true -trimpath -ldflags="-s -w" -o "$out\engine\gleam.exe" ./cmd/gleam
go version -m "$out\engine\gleam.exe"
node desktop/finance-pilot/stage.cjs $build "$out\engine" "$out\windows"
& .\desktop\node_modules\.bin\electron-builder.cmd --projectDir "$out\windows" --config "$out\windows\builder.json" --win nsis --x64 --publish never
```

The optional final staging argument points to a verified Electron distribution cache. Check the recorded VCS revision, clean tree flag, extracted engine, package hashes and actual Authenticode status before internal handoff. The Preview app ID is retained for upgrades. Keep working files outside installation folders. Verify upgrades, recovery from saved JSON and uninstall in a disposable per-user path. Distribution requires separate approval.

### Destination regression

In a disposable Windows test profile, use a regular test file as the parent of a proposed destination. Run the staged installer with `/S` and that destination as the final `/D=` argument. Expect exit code 5, unchanged file bytes, and unchanged uninstall registration and shortcuts. With a prior Preview or Pilot test install, also compare its engine digest before and after the failed attempt. Retry with an empty writable folder containing spaces and Chinese characters. Check the program, engine, uninstaller and user data. The preflight tests initial writability, without guaranteeing rollback after later disk or permission failures.
