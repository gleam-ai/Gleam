# Gleam v0.0.47 — 统一浅色清新视觉、官网 v0.2 改版

**版本**: v0.0.47
**日期**: 2026-12-15
**基线**: v0.0.46

## 下载

| 文件 | 说明 |
| --- | --- |
| `Gleam-Setup.exe` | Windows 桌面安装包，含 Electron、内置 Node/uv 运行时与 gleam v0.0.47 sidecar |
| `gleam-windows-amd64.exe` | Windows CLI |
| `gleam-darwin-amd64` / `gleam-darwin-arm64` | macOS Intel / Apple Silicon CLI |
| `gleam-linux-amd64` | Linux x86_64 CLI |
| `latest.yml` / `Gleam-Setup.exe.blockmap` | 桌面自动更新频道与增量更新元数据 |
| `CHECKSUMS-v0.0.47.txt` | 四个扁平 CLI 资产的 SHA-256 校验和 |

## 本版更新

### App 配色收敛

- 强调色固定为单一品牌绿：浅色 `#0e6b4f`、深色 `#4cc38a`，`data-accent` 恒为 `gleam`。
- 12 层 CSS 去除按面重绘的暖纸/陶土配色，统一为中性浅色表面与清晰边界。
- 移除旧主题包、额外强调色选择器及相关前端死代码与文案。
- 外观设置仅保留显示模式（跟随系统/浅色/深色）、排版、思考状态与应用图标。

### 官网 v0.2

- 中英文介绍页统一浅色纸底深绿视觉体系，仅首屏标题保留宋体。
- 版本徽标与发布日期放回 `id="dl-version"` / `id="dl-date"`，与 `internal/buildinfo` 及 Release 发布日期保持同一口径。
- 恢复介绍页下载区的版本与发布日期展示。

### 细节修复

- 设置页文本输入改用表面 token，修复浅色模式下输入框呈浏览器默认底色的观感问题。

## 升级

- **桌面版**：下载 `Gleam-Setup.exe` 覆盖安装，或使用应用内更新检查；用户数据保留在 `~/.gleam`。
- **CLI**：替换对应平台的二进制即可。

## 已知边界

- 不再提供多主题包与额外强调色切换，仅保留深浅模式。
- 官网为静态页，版本与发布日期由发布流程同步。
