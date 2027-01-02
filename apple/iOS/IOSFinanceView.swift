import SwiftUI
import UniformTypeIdentifiers

struct IOSFinanceView: View {
    @Environment(\.gleamPalette) private var palette
    @EnvironmentObject private var store: IOSStore
    @EnvironmentObject private var prefs: IOSPreferences
    @State private var importing = false
    @State private var leftName = ""
    @State private var rightName = ""
    @State private var leftRows: [String] = []
    @State private var rightRows: [String] = []
    @State private var viewed: Set<String> = []
    @State private var pickingLeft = true
    @State private var note = ""

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text(prefs.t("财务工作台", "Finance workbench"))
                    .font(.title2.weight(.semibold))
                Text(prefs.t(
                    "用文件选择器导入银行流水和财务账，然后逐笔审阅。结果供人工复核，不是审计结论。",
                    "Import a bank statement and ledger with the document picker, then review each line. Results are for human review."
                ))
                .font(.subheadline)
                .foregroundStyle(palette.foregroundMuted)

                Text(store.engineNote)
                    .font(.footnote)
                    .foregroundStyle(palette.warning)

                Button(prefs.t("导入左侧 CSV", "Import left CSV")) {
                    pickingLeft = true
                    importing = true
                }
                .buttonStyle(.glassProminent)
                .accessibilityLabel(prefs.t("导入左侧 CSV", "Import left CSV"))

                Button(prefs.t("导入右侧 CSV", "Import right CSV")) {
                    pickingLeft = false
                    importing = true
                }
                .buttonStyle(.glass)

                if !leftName.isEmpty {
                    Text("\(prefs.t("左侧", "Left")) · \(leftName)").font(.subheadline)
                }
                if !rightName.isEmpty {
                    Text("\(prefs.t("右侧", "Right")) · \(rightName)").font(.subheadline)
                }

                if !note.isEmpty {
                    Text(note).font(.footnote).foregroundStyle(palette.foregroundMuted)
                }

                Text(prefs.t("逐笔审阅", "Line review"))
                    .font(.headline)
                ForEach(reviewRows, id: \.self) { row in
                    HStack(alignment: .top) {
                        Text(row)
                            .font(.footnote.monospaced())
                            .frame(maxWidth: .infinity, alignment: .leading)
                        Button(viewed.contains(row) ? prefs.t("已看过", "Viewed") : prefs.t("标为已看", "Mark viewed")) {
                            viewed.insert(row)
                        }
                        .buttonStyle(.glass)
                    }
                    .padding(10)
                    .gleamQuietSurface(cornerRadius: 8)
                }
            }
            .padding(20)
        }
        .background(palette.background)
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

    private var reviewRows: [String] {
        leftRows.enumerated().map { "L\($0.offset + 1) \($0.element)" }
            + rightRows.enumerated().map { "R\($0.offset + 1) \($0.element)" }
    }

    private func importFile(_ url: URL) {
        let accessed = url.startAccessingSecurityScopedResource()
        defer {
            if accessed { url.stopAccessingSecurityScopedResource() }
        }
        do {
            let text = try String(contentsOf: url, encoding: .utf8)
            let rows = text.split(whereSeparator: \.isNewline).map(String.init)
            if pickingLeft {
                leftName = url.lastPathComponent
                leftRows = rows
            } else {
                rightName = url.lastPathComponent
                rightRows = rows
            }
            if store.engineReachable {
                note = prefs.t(
                    "文件已导入。这台设备上的引擎若能读到这些文件，才能做对账；当前只提供逐笔审阅。",
                    "Files imported. Reconciliation can run only if a reachable engine can read them. This screen currently offers line review."
                )
            } else {
                note = prefs.t(
                    "文件已导入，可逐笔审阅。对账没有运行：这台设备连不上 Go 引擎，也不会假装核对已经完成。",
                    "Files imported for line review. Reconciliation did not run because no Go engine is reachable."
                )
            }
        } catch {
            note = error.localizedDescription
        }
    }
}
