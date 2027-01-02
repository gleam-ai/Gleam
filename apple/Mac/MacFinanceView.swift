import AppKit
import SwiftUI

struct MacFinanceView: View {
    @Environment(\.gleamPalette) private var palette
    @EnvironmentObject private var engine: GleamEngine
    @EnvironmentObject private var prefs: MacPreferences
    @State private var tab = 0
    @State private var workspace = ""
    @State private var left = ""
    @State private var right = ""
    @State private var output = "finance-out"
    @State private var parentCSV = ""
    @State private var subsidiary = ""
    @State private var crossOut = "finance-cross"
    @State private var status = ""
    @State private var resultText = ""
    @State private var runID = ""
    @State private var differences: [[String: Any]] = []
    @State private var viewed: Set<Int> = []
    @State private var busy = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text(prefs.t("财务工作台", "Finance workbench"))
                    .font(.system(size: 22, weight: .semibold))
                    .foregroundStyle(palette.foreground)
                Text(prefs.t(
                    "银行流水对账与集团往来核对，全部在本机确定性计算，不调用模型。结果供人工复核，不是审计结论。",
                    "Bank reconciliation and intercompany checks run locally. Results are for human review, not an audit opinion."
                ))
                .font(.system(size: 13))
                .foregroundStyle(palette.foregroundMuted)

                HStack {
                    Text(workspace.isEmpty ? prefs.t("还没有工作区", "No workspace yet") : workspace)
                        .font(.system(size: 12))
                        .foregroundStyle(palette.foregroundMuted)
                    Spacer()
                    Button(prefs.t("选择工作区", "Choose workspace"), action: pickWorkspace)
                        .buttonStyle(.glass)
                }

                Picker("", selection: $tab) {
                    Text(prefs.t("银行流水对账", "Bank reconciliation")).tag(0)
                    Text(prefs.t("集团往来核对", "Intercompany check")).tag(1)
                    Text(prefs.t("逐笔审阅", "Line review")).tag(2)
                }
                .pickerStyle(.segmented)

                if tab == 0 {
                    financeField(prefs.t("左侧 CSV（银行流水）", "Left CSV (bank)"), text: $left)
                    financeField(prefs.t("右侧 CSV（财务账）", "Right CSV (ledger)"), text: $right)
                    financeField(prefs.t("产出目录", "Output folder"), text: $output)
                    Text(prefs.t("差额口径为右减左", "Difference is right minus left"))
                        .font(.system(size: 12))
                        .foregroundStyle(palette.foregroundFaint)
                    Button(prefs.t("开始对账", "Reconcile"), action: runReconcile)
                        .buttonStyle(.glassProminent)
                        .disabled(busy)
                } else if tab == 1 {
                    financeField(prefs.t("母公司往来 CSV", "Parent ledger CSV"), text: $parentCSV)
                    financeField(prefs.t("子公司往来 CSV", "Subsidiary ledger CSV"), text: $subsidiary)
                    financeField(prefs.t("产出目录", "Output folder"), text: $crossOut)
                    Text(prefs.t("勾稽平的判定是双边金额之和为零，不是相等。", "A balanced pair sums to zero; the amounts are not required to be equal."))
                        .font(.system(size: 12))
                        .foregroundStyle(palette.foregroundFaint)
                    Button(prefs.t("开始核对", "Check ledgers"), action: runCrosscheck)
                        .buttonStyle(.glassProminent)
                        .disabled(busy)
                } else {
                    reviewPane
                }

                if !status.isEmpty {
                    Text(status)
                        .font(.system(size: 12))
                        .foregroundStyle(palette.foreground)
                }
                if !resultText.isEmpty {
                    Text(resultText)
                        .font(.system(size: 12, design: .monospaced))
                        .foregroundStyle(palette.foregroundMuted)
                        .textSelection(.enabled)
                }
            }
            .padding(28)
            .frame(maxWidth: 860, alignment: .leading)
        }
        .background(palette.background)
        .task { await loadWorkspace() }
    }

    private var reviewPane: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(prefs.t("逐笔审阅只标记已看过的差异，不改计算结果。", "Line review marks rows as viewed. It does not change the calculation."))
                .font(.system(size: 12))
                .foregroundStyle(palette.foregroundMuted)
            if differences.isEmpty {
                Text(prefs.t("先完成一次对账或核对，再在这里逐笔看差异。", "Finish a reconciliation or check first, then review each difference here."))
                    .foregroundStyle(palette.foregroundFaint)
            }
            ForEach(Array(differences.enumerated()), id: \.offset) { index, row in
                HStack(alignment: .top) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(row["status"] as? String ?? prefs.t("差异", "Difference"))
                            .font(.system(size: 13, weight: .medium))
                        Text(String(describing: row))
                            .font(.system(size: 11, design: .monospaced))
                            .foregroundStyle(palette.foregroundMuted)
                            .lineLimit(4)
                    }
                    Spacer()
                    Button(viewed.contains(index) ? prefs.t("已看过", "Viewed") : prefs.t("标为已看", "Mark viewed")) {
                        viewed.insert(index)
                    }
                    .buttonStyle(.glass)
                }
                .padding(10)
                .gleamQuietSurface(cornerRadius: 8)
            }
        }
    }

    private func financeField(_ title: String, text: Binding<String>) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title)
                .font(.system(size: 12, weight: .medium))
            HStack {
                TextField(title, text: text)
                    .textFieldStyle(.roundedBorder)
                Button(prefs.t("选择", "Choose")) { pickFile(into: text) }
                    .buttonStyle(.glass)
            }
        }
    }

    private func loadWorkspace() async {
        guard engine.isReady else {
            status = engine.failureReason ?? prefs.t("引擎尚未就绪", "Engine is not ready")
            return
        }
        do {
            let json = try await engine.apiGET("/api/workspace")
            workspace = json["workspace"] as? String ?? ""
        } catch {
            status = engine.apiErrorText(error)
        }
    }

    private func pickWorkspace() {
        let panel = NSOpenPanel()
        panel.canChooseDirectories = true
        panel.canChooseFiles = false
        panel.allowsMultipleSelection = false
        guard panel.runModal() == .OK, let url = panel.url else { return }
        Task {
            do {
                let json = try await engine.apiPOST("/api/workspace", body: ["path": url.path])
                workspace = json["workspace"] as? String ?? url.path
            } catch {
                status = engine.apiErrorText(error)
            }
        }
    }

    private func pickFile(into text: Binding<String>) {
        let panel = NSOpenPanel()
        panel.canChooseFiles = true
        panel.canChooseDirectories = false
        guard panel.runModal() == .OK, let url = panel.url else { return }
        Task { await importFile(url, into: text) }
    }

    private func importFile(_ url: URL, into text: Binding<String>) async {
        do {
            if workspace.isEmpty {
                let home = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Gleam")
                try FileManager.default.createDirectory(at: home, withIntermediateDirectories: true)
                let json = try await engine.apiPOST("/api/workspace", body: ["path": home.path])
                workspace = json["workspace"] as? String ?? home.path
            }
            let dest = URL(fileURLWithPath: workspace).appendingPathComponent(url.lastPathComponent)
            if dest.path != url.path {
                if FileManager.default.fileExists(atPath: dest.path) {
                    try FileManager.default.removeItem(at: dest)
                }
                try FileManager.default.copyItem(at: url, to: dest)
            }
            text.wrappedValue = url.lastPathComponent
        } catch {
            status = engine.apiErrorText(error)
        }
    }

    private func runReconcile() {
        busy = true
        status = prefs.t("正在提交本地核对任务…", "Submitting local reconciliation…")
        Task {
            defer { busy = false }
            await ensureWorkspace()
            do {
                let json = try await engine.apiPOST(
                    "/api/tools/call",
                    body: [
                        "name": "finance.reconcile_csv",
                        "args": ["left_csv": left, "right_csv": right, "output_dir": output],
                        "request_id": UUID().uuidString,
                    ],
                    timeout: 300
                )
                await handleFinanceResult(json)
            } catch {
                status = engine.apiErrorText(error)
                resultText = ""
            }
        }
    }

    private func runCrosscheck() {
        busy = true
        status = prefs.t("正在提交本地核对任务…", "Submitting local check…")
        Task {
            defer { busy = false }
            await ensureWorkspace()
            do {
                let json = try await engine.apiPOST(
                    "/api/tools/call",
                    body: [
                        "name": "accounting.cross_ledger_check",
                        "args": ["parent_csv": parentCSV, "subsidiary_csv": subsidiary, "output_dir": crossOut],
                        "request_id": UUID().uuidString,
                    ],
                    timeout: 300
                )
                await handleFinanceResult(json)
            } catch {
                status = engine.apiErrorText(error)
                resultText = ""
            }
        }
    }

    private func ensureWorkspace() async {
        if workspace.isEmpty {
            await loadWorkspace()
        }
    }

    private func handleFinanceResult(_ json: [String: Any]) async {
        if let error = json["error"] as? String, !error.isEmpty {
            status = error
            return
        }
        status = prefs.t("核对完成。结果供人工复核，不是审计结论。", "Check finished. Results are for human review, not an audit opinion.")
        if let output = json["output"] {
            resultText = String(describing: output)
        } else {
            resultText = String(describing: json)
        }
        if let id = json["finance_run_id"] as? String, !id.isEmpty {
            runID = id
            await loadDifferences(id)
            tab = 2
        }
    }

    private func loadDifferences(_ id: String) async {
        do {
            let json = try await engine.apiGET("/api/finance/runs/\(id)/differences?page=1&page_size=100")
            differences = json["differences"] as? [[String: Any]] ?? json["items"] as? [[String: Any]] ?? []
            viewed = []
        } catch {
            status = engine.apiErrorText(error)
        }
    }
}
