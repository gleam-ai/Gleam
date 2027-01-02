import SwiftUI
import UniformTypeIdentifiers

struct IOSFinanceView: View {
    @Environment(\.gleamPalette) private var palette
    @EnvironmentObject private var prefs: IOSPreferences
    @State private var importing = false
    @State private var pickingLeft = true
    @State private var leftName = ""
    @State private var rightName = ""
    @State private var leftCSV = ""
    @State private var rightCSV = ""
    @State private var note = ""
    @State private var result: GleamFinanceResult?
    @State private var viewed: Set<String> = []

    var body: some View {
        Form {
            Section(prefs.t("财务", "Finance")) {
                Text(prefs.t(
                    "导入银行流水和财务账，在这台设备上核对并逐笔审阅。结果供人工复核，不是审计结论。",
                    "Import a bank statement and ledger, then reconcile and review each line on this device."
                ))
                .foregroundStyle(palette.foregroundMuted)
                Button(prefs.t("导入银行流水", "Import bank CSV")) {
                    pickingLeft = true
                    importing = true
                }
                Button(prefs.t("导入财务账", "Import ledger CSV")) {
                    pickingLeft = false
                    importing = true
                }
                Button(prefs.t("载入示例并对账", "Load samples and reconcile"), action: loadSamplesAndRun)
                if !leftName.isEmpty {
                    LabeledContent(prefs.t("银行流水", "Bank"), value: leftName)
                }
                if !rightName.isEmpty {
                    LabeledContent(prefs.t("财务账", "Ledger"), value: rightName)
                }
                Button(prefs.t("开始对账", "Reconcile"), action: run)
                    .disabled(leftCSV.isEmpty || rightCSV.isEmpty)
                if !note.isEmpty {
                    Text(note)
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
                    ForEach(result.rows) { row in
                        VStack(alignment: .leading, spacing: 6) {
                            Text("\(row.transactionID) · \(row.statusTitle)")
                            Text(reviewDetail(row))
                                .font(.footnote)
                                .foregroundStyle(palette.foregroundMuted)
                            Button(viewed.contains(row.id) ? prefs.t("已看过", "Viewed") : prefs.t("标为已看", "Mark viewed")) {
                                viewed.insert(row.id)
                            }
                        }
                    }
                }
            }
        }
        .navigationTitle(prefs.t("财务", "Finance"))
        .fileImporter(isPresented: $importing, allowedContentTypes: [.commaSeparatedText, .plainText, .data]) { result in
            switch result {
            case .success(let url):
                importFile(url)
            case .failure(let error):
                note = error.localizedDescription
            }
        }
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

    private func importFile(_ url: URL) {
        let accessed = url.startAccessingSecurityScopedResource()
        defer {
            if accessed { url.stopAccessingSecurityScopedResource() }
        }
        do {
            let text = try String(contentsOf: url, encoding: .utf8)
            if pickingLeft {
                leftName = url.lastPathComponent
                leftCSV = text
            } else {
                rightName = url.lastPathComponent
                rightCSV = text
            }
            note = prefs.t("文件已导入。", "File imported.")
        } catch {
            note = error.localizedDescription
        }
    }

    private func loadSamplesAndRun() {
        leftCSV = GleamFinance.sampleCSV(named: "demo-bank.csv") ?? ""
        rightCSV = GleamFinance.sampleCSV(named: "demo-book.csv") ?? ""
        leftName = leftCSV.isEmpty ? "" : "demo-bank.csv"
        rightName = rightCSV.isEmpty ? "" : "demo-book.csv"
        run()
    }

    private func run() {
        do {
            result = try GleamFinance.reconcile(leftName: leftName, leftCSV: leftCSV, rightName: rightName, rightCSV: rightCSV)
            viewed = []
            note = prefs.t("核对完成。结果供人工复核，不是审计结论。", "Check finished. Results are for human review.")
        } catch {
            result = nil
            note = (error as? GleamFinanceError)?.text ?? error.localizedDescription
        }
    }
}
