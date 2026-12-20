<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="website/favicon.svg">
  <img width="64" src="website/favicon.svg" alt="Gleam">
</picture>

# Gleam 微光

**面向专业行业的本地优先、安全可信、业务结果可验证的智能工作平台。**

[![Release](https://img.shields.io/github/v/release/gleam-ai/Gleam?label=version&color=22c55e)](https://github.com/gleam-ai/Gleam/releases)
[![License](https://img.shields.io/github/license/gleam-ai/Gleam?color=22c55e)](LICENSE)
[![Go](https://img.shields.io/badge/Go-1.22+-00ADD8?logo=go&logoColor=white)](https://go.dev/)

[Download v0.0.47](https://github.com/gleam-ai/Gleam/releases/latest) · [Website](https://gleam.wangjn.top) · [Docs](docs/)

</div>

---

Gleam is an open-source, local-first platform for professional work. It combines an AI agent for general tasks with dedicated workflows that let people verify results against source records. Our first industry workflow is **bank reconciliation for company finance teams**.

**Finance Pilot · 内部试用** — 企业财务和出纳可在本机核对一份银行流水和一份账簿，无需模型。已用虚构数据验证导入、逐笔复核、恢复和导出。真实财务人员试用尚未开展。下方公开版下载与内部试点包分开提供。参阅[中文试点指南](docs/finance-pilot.zh-CN.md)。

Local-first means that conversations, memory, tasks and audit records are stored locally by default. Cloud model calls, network tools, external MCP servers and other connected services may transmit data outside the device. See [SECURITY.md](SECURITY.md) and [known limits](docs/known-limits.md) for the present security boundaries.

The Go core is distributed as a single **~16 MB** binary. The desktop shell (Electron) wraps it into a double-click installer (~150 MB) with bundled Node and uv runtimes.

<img src="assets/screenshots/gleam-desktop-2026-10-23.png" alt="Gleam Desktop with CUA Integration">

## What's new in v0.0.47

- **Unified fresh palette**: the App converges on one fixed brand green (`#0e6b4f` light / `#4cc38a` dark) with clean light surfaces, removing the layered warm-paper repaint and per-theme accent switchers
- **Simpler appearance settings**: color mode (system / light / dark) and typography remain; legacy theme bundles and extra accents are gone
- **Redesigned website**: the Chinese and English landing pages share a light paper-and-green visual system, with a single workbench switcher and version/date badges wired to the release owner
- **Settings input fix**: text inputs use surface tokens instead of the browser's default field color

v0.0.46 added four permission tiers with `browser_use`, the finance reconciliation workspace, and release-gate fixes. Earlier releases (v0.0.27–v0.0.46) are documented in [CHANGELOG.md](CHANGELOG.md); per-version release notes and publishing guides are archived under [docs/releases/](docs/releases/).

## What you get

- **Plan → Execute → Reflect** — DAG-based task execution with 0–100 scoring and automatic replanning on low scores
- **Desktop Control (CUA)** — Natural language control of Chrome, WeChat, VSCode via Windows UI Automation
- **Local-first** — conversations, memory, tasks, and audit logs stay on your machine by default
- **24 LLM provider entries** — GLM, DeepSeek, Kimi, Qwen, OpenAI, Anthropic, OpenRouter, and more, with multi-model tier routing. Provider configuration is not evidence that every model and capability has passed live testing
- **47 built-in tools** — file, shell, web, browser automation, git, desktop integration, memory, scheduling — plus MCP for unlimited extensions
- **8 expert roles** — general assistant, analyst, writer, engineer, PM, researcher, finance reconciler, and ops — plus custom roles. Roles are a starting point, not a complete industry solution
- **Skill system** — successful executions crystallize into reusable, versioned skills with success-rate tracking
- **Token efficient** — compact schemas, exponential backoff, role prompt optimization: **55% less token usage**

## Product direction

Gleam aims to serve professionals handling sensitive documents and data, beginning with accounting and finance. General-purpose agents remain the shared foundation; industry workflows, privacy controls and reviewable outputs are the differentiators.

| Industry | Initial workflow | Reviewable output | Status |
|----------|------------------|-------------------|--------|
| Corporate finance | Compare a bank statement with a ledger | Source rows, differences, review decisions and exports | [Internal pilot](docs/finance-local.md) tested on synthetic files. Practitioner testing pending |
| Legal / contracts | Identify and cite potentially risky contract clauses | Human-reviewable clause report | Candidate next workflow |
| Internal audit / compliance | Inspect supporting records and flag exceptions | Traceable exception report | Planned exploration |
| Banking | Check completeness of application materials | Preliminary checklist for human review | Planned exploration |

The dedicated finance desk runs deterministic rules offline. It pairs one account's files in a single currency. Users review ambiguous matches and keep both originals with saved progress. The Windows pilot is separate from the public desktop release and the general agent's finance role. Local processing provides neither OS-level isolation nor financial compliance certification.

### Privacy and deployment goals

The roadmap prioritizes explicit data-flow controls, scoped file and tool access, model egress approval, redaction, local execution where possible and auditability. A strict local mode and controlled online mode must be enforced in the execution layer and verified before they are described as guarantees. Private deployment and organizational governance are future directions, not certifications or current enterprise features.

### Open-source and enterprise direction

The existing repository remains MIT-licensed. The proposed open-core direction keeps community use, the core agent, model integrations and baseline privacy protections accessible. Future paid offerings may include enterprise private deployment, organization-level administration, centrally managed policies and auditing, advanced industry integrations and support. No enterprise edition, pricing, or license change is announced by this roadmap.

### Near-term priorities

- Audit the current architecture, documented limits, model adapters and security boundaries; establish reproducible test baselines.
- Validate provider connections and capabilities with real API tests when credentials are available, distinguishing live, mock, blocked and unsupported results.
- Develop a distinctly Gleam design system and a task- and deliverable-centered desktop experience.
- Complete and test one real accounting reconciliation workflow before expanding into other industries.
- Verify permissions and outbound data controls, then validate reuse with a second professional workflow.

## Quick start

**Windows (recommended):** Download `Gleam-Setup.exe` from [Releases](https://github.com/gleam-ai/Gleam/releases/latest) — one-click install, no setup needed.

**CLI (all platforms):**

```bash
# Download from releases, then:
./gleam app                                    # Desktop window with CUA
./gleam goal "organize my markdown files"      # Run a task
./gleam goal "open chrome and visit github.com"  # Computer automation!
./gleam goal "summarize this repo" --mock-llm  # Offline demo, no API key
```

Connect a real model by setting your API key in the settings page or via environment variable:

```bash
export GLEAM_API_KEY=your-key
./gleam goal "list and summarize recent git changes"
```

## Architecture

```
cmd/gleam/          CLI entry points (app / serve / goal / webui / desktop-sidecar)
internal/agent/     Plan-Execute-Reflect engine + CUA adapter
internal/tools/     File, shell, web, git, desktop, MCP client
internal/cua/       Computer Use Automation (adapter, router, safety)
internal/llm/       Multi-protocol client (OpenAI Chat / Responses / Anthropic)
internal/webui/     HTTP REST + SSE + embedded frontend (i18n)
internal/harness/   Memory, safety gate, scheduler, skills, worktrees
desktop/            Electron shell (tray, auto-update, bundled runtimes)
vscode-gleam/       VS Code extension with CUA support
```

## Local HTTP API

The desktop window and the CLI drive the embedded web UI over a local HTTP API (bound to `127.0.0.1`, token-gated). This list is the **owner of user-visible endpoints**: `scripts/check-api-docs.py` fails the build when a route is registered in `internal/webui` but missing here — or listed here but not registered.

<details>
<summary>All 114 endpoints</summary>

- **Account** — `/api/account` · `/api/account/configure` · `/api/account/oauth` · `/api/account/signin` · `/api/account/signout` · `/api/account/signup`
- **Approvals** — `/api/approvals` · `/api/approvals/{id}`
- **Connections** — `/api/connections`
- **Context** — `/api/context` · `/api/context/clear` · `/api/context/compress`
- **Conversations** — `/api/conversation/reset` · `/api/conversations` · `/api/conversations/{id}` · `/api/conversations/{id}/activate` · `/api/conversations/search`
- **Cues** — `/api/cues` · `/api/cues/{id}/adopt` · `/api/cues/{id}/dismiss` · `/api/cues/unsuppress`
- **Daemon** — `/api/daemon`
- **Events (SSE)** — `/api/events`
- **Feedback** — `/api/feedback` · `/api/feedback/{id}` · `/api/feedback/{id}/resend` · `/api/feedback/attachment` · `/api/feedback/context`
- **Files** — `/api/fs`
- **Local reconciliation** — Run `gleam finance-local` to [review two CSVs in a separate local workspace](docs/finance-local.md). `POST /api/finance/local` and `POST /api/finance/review` are available only on its own loopback listener.
- **Finance** — `/api/finance/runs/{run_id}` · `/api/finance/runs/{run_id}/differences` · `/api/finance/runs/{run_id}/source` · `/api/finance/runs/{run_id}/download`
- **Geo** — `/api/geo` · `/api/geo/analyze` · `/api/geo/history`
- **Goals** — `/api/goals` · `/api/goals/{id}` · `/api/goals/{id}/cancel` · `/api/goals/{id}/diff` · `/api/goals/{id}/revert`
- **CLI status** — `/api/go-status` · `/api/go-status/install`
- **Growth** — `/api/growth` · `/api/growth/recent`
- **Hardware** — `/api/hardware/configure-wifi` · `/api/hardware/connect` · `/api/hardware/devices` · `/api/hardware/disconnect` · `/api/hardware/info/{id}` · `/api/hardware/instances` · `/api/hardware/receive` · `/api/hardware/scan-wifi` · `/api/hardware/send`
- **Hooks** — `/api/hooks/{name}`
- **Heartbeat** — `/api/heartbeat`
- **Images** — `/api/images/{name}`
- **Import** — `/api/import/apply` · `/api/import/scan`
- **Info** — `/api/info`
- **LLM** — `/api/llm/models` · `/api/llm/test`
- **Local data** — `/api/local-data`
- **Market** — `/api/market/mcp` · `/api/market/mcp/install` · `/api/market/runtimes` · `/api/market/skills` · `/api/market/skills/install` · `/api/market/sources`
- **MCP** — `/api/mcp` · `/api/mcp/{name}` · `/api/mcp/{name}/enabled` · `/api/mcp/{name}/reconnect`
- **Memory** — `/api/memory` · `/api/memory/{id}`
- **Models** — `/api/models` · `/api/models/{id}` · `/api/models/{id}/activate` · `/api/models/{id}/default`
- **Network** — `/api/network`
- **Onboarding** — `/api/onboarding`
- **Providers** — `/api/providers`
- **Questions** — `/api/questions` · `/api/questions/{id}`
- **Readiness** — `/api/readiness`
- **Roles** — `/api/roles`
- **Schedules** — `/api/schedules` · `/api/schedules/{name}` · `/api/schedules/{name}/enabled` · `/api/schedules/{name}/notify`
- **Security** — `/api/security/audit` · `/api/security/audit/verify` · `/api/security/role-scope`
- **Settings** — `/api/settings`
- **Show window** — `/api/show-window`
- **Skills** — `/api/skills` · `/api/skills/{name}` · `/api/skills/{name}/enabled` · `/api/skills/{name}/run`
- **Spaces** — `/api/spaces` · `/api/spaces/{id}` · `/api/spaces/{id}/activate`
- **SSH** — `/api/ssh/hosts`
- **Tools** — `/api/tools` · `/api/tools/call` · `/api/tools/permission`
- **Todos** — `/api/todos/{task_id}`
- **Update** — `/api/update/apply` · `/api/update/check` · `/api/update/desktop/{name}`
- **Workspace** — `/api/workspace` · `/api/workspace/clear`
- **Worktrees** — `/api/worktrees` · `/api/worktrees/{id}`

</details>

## Platform support

| Platform | Format | Notes |
|----------|--------|-------|
| **Windows** | NSIS installer (~150 MB) | Bundled Node + uv, tray icon, auto-update |
| **Windows / macOS / Linux** | Single binary (~16 MB) | CLI + embedded web UI |

Unsigned binaries — macOS Gatekeeper and Windows SmartScreen will prompt once on first run.

## Contributing

PRs welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for commit conventions and local dev setup.

## License

[MIT](LICENSE) · Built with Go, running locally.
