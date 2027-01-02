import AppKit
import SwiftUI

struct MacFinanceView: View {
    @Environment(\.gleamPalette) private var palette
    @EnvironmentObject private var prefs: MacPreferences
    @State private var leftName = ""
    @State private var rightName = ""
    @State private var leftCSV = ""
    @State private var rightCSV = ""
    @State private var status = ""
    @State private var result: GleamFinanceResult?
    @State private var viewed: Set<String> = []

    var body: some View {
        Form {
            Section(prefs.t("财务", "Finance")) {
                Text(prefs.t(
                    "选择银行流水和财务账，在这台 Mac 上核对。结果供人工复核，不是审计结论。",
                    "Choose a bank statement and ledger, then reconcile on this Mac. Results are for human review."
                ))
                .foregroundStyle(palette.foregroundMuted)
                LabeledContent(prefs.t("银行流水", "Bank CSV"), value: leftName.isEmpty ? prefs.t("未选择", "None") : leftName)
                LabeledContent(prefs.t("财务账", "Ledger CSV"), value: rightName.isEmpty ? prefs.t("未选择", "None") : rightName)
                HStack {
                    Button(prefs.t("选择银行流水", "Choose bank CSV")) { pick(left: true) }
                    Button(prefs.t("选择财务账", "Choose ledger CSV")) { pick(left: false) }
                    Button(prefs.t("载入示例", "Load samples"), action: loadSamples)
                    Button(prefs.t("开始对账", "Reconcile"), action: run)
                        .disabled(leftCSV.isEmpty || rightCSV.isEmpty)
                }
                if !status.isEmpty {
                    Text(status)
                }
            }
            if let result {
                Section(prefs.t("合计", "Totals")) {
                    LabeledContent(prefs.t("左侧合计", "Left total"), value: result.leftTotal)
                    LabeledContent(prefs.t("右侧合计", "Right total"), value: result.rightTotal)
                    LabeledContent(prefs.t("差额（右减左）", "Difference"), value: result.difference)
                    LabeledContent(prefs.t("已匹配", "Matched"), value: "\(result.matched)")
                }
                Section(prefs.t("逐笔审阅", "Line review")) {
                    if result.rows.isEmpty {
                        Text(prefs.t("没有差异。", "No differences."))
                    }
                    ForEach(result.rows) { row in
                        HStack(alignment: .top) {
                            VStack(alignment: .leading, spacing: 4) {
                                Text("\(row.transactionID) · \(row.statusTitle)")
                                Text(reviewDetail(row))
                                    .foregroundStyle(palette.foregroundMuted)
                            }
                            Spacer()
                            Button(viewed.contains(row.id) ? prefs.t("已看过", "Viewed") : prefs.t("标为已看", "Mark viewed")) {
                                viewed.insert(row.id)
                            }
                        }
                    }
                }
            }
        }
        .formStyle(.grouped)
        .background(palette.background)
    }

    private func reviewDetail(_ row: GleamFinanceRow) -> String {
        var parts: [String] = []
        if !row.leftAmount.isEmpty || !row.leftDate.isEmpty {
            parts.append("左 \(row.leftDate) \(row.leftAmount)")
        }
        if !row.rightAmount.isEmpty || !row.rightDate.isEmpty {
            parts.append("右 \(row.rightDate) \(row.rightAmount)")
        }
        return parts.joined(separator: " · ")
    }

    private func pick(left: Bool) {
        let panel = NSOpenPanel()
        panel.canChooseFiles = true
        panel.canChooseDirectories = false
        panel.allowedContentTypes = [.commaSeparatedText, .plainText]
        guard panel.runModal() == .OK, let url = panel.url else { return }
        do {
            let text = try String(contentsOf: url, encoding: .utf8)
            if left {
                leftName = url.lastPathComponent
                leftCSV = text
            } else {
                rightName = url.lastPathComponent
                rightCSV = text
            }
            status = prefs.t("文件已选择。", "File selected.")
        } catch {
            status = error.localizedDescription
        }
    }

    private func loadSamples() {
        leftCSV = GleamFinance.sampleCSV(named: "demo-bank.csv") ?? ""
        rightCSV = GleamFinance.sampleCSV(named: "demo-book.csv") ?? ""
        leftName = leftCSV.isEmpty ? "" : "demo-bank.csv"
        rightName = rightCSV.isEmpty ? "" : "demo-book.csv"
        status = leftCSV.isEmpty ? prefs.t("示例文件不在应用包里。", "Sample files are not in the app bundle.") : prefs.t("已载入示例文件。", "Sample files loaded.")
    }

    private func run() {
        do {
            result = try GleamFinance.reconcile(leftName: leftName, leftCSV: leftCSV, rightName: rightName, rightCSV: rightCSV)
            viewed = []
            status = prefs.t("核对完成。结果供人工复核，不是审计结论。", "Check finished. Results are for human review.")
        } catch {
            result = nil
            status = (error as? GleamFinanceError)?.text ?? error.localizedDescription
        }
    }
}
