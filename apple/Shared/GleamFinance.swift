import Foundation

struct GleamFinanceRow: Identifiable, Equatable {
    var id: String { "\(transactionID)-\(status)-\(leftRow ?? 0)-\(rightRow ?? 0)" }
    var transactionID: String
    var status: String
    var leftDate: String
    var rightDate: String
    var leftAmount: String
    var rightAmount: String
    var leftRow: Int?
    var rightRow: Int?

    var statusTitle: String {
        switch status {
        case "matched": "已匹配"
        case "amount_mismatch": "金额不一致"
        case "date_mismatch": "日期不一致"
        case "only_in_left": "只在左侧"
        case "only_in_right": "只在右侧"
        case "duplicate_id": "编号重复"
        case "invalid": "无法读取"
        default: status
        }
    }
}

struct GleamFinanceResult: Equatable {
    var leftName: String
    var rightName: String
    var matched: Int
    var amountMismatch: Int
    var dateMismatch: Int
    var onlyInLeft: Int
    var onlyInRight: Int
    var duplicateID: Int
    var leftTotal: String
    var rightTotal: String
    var difference: String
    var rows: [GleamFinanceRow]
}

enum GleamFinanceError: Error {
    case message(String)

    var text: String {
        switch self {
        case .message(let text): text
        }
    }
}

enum GleamFinance {
    static func reconcile(leftName: String, leftCSV: String, rightName: String, rightCSV: String) throws -> GleamFinanceResult {
        if leftCSV == rightCSV {
            throw GleamFinanceError.message("左右文件内容完全相同，未执行核对。")
        }
        let left = try parse(leftCSV, side: "左侧")
        let right = try parse(rightCSV, side: "右侧")
        let ids = Set(left.byID.keys).union(right.byID.keys)
        let ordered = ids.sorted()
        var rows: [GleamFinanceRow] = []
        var matched = 0
        var amountMismatch = 0
        var dateMismatch = 0
        var onlyInLeft = 0
        var onlyInRight = 0
        var duplicateID = 0

        for id in ordered {
            let lrows = left.byID[id] ?? []
            let rrows = right.byID[id] ?? []
            let status: String
            if lrows.count > 1 || rrows.count > 1 {
                status = "duplicate_id"
                duplicateID += 1
            } else if lrows.isEmpty {
                status = "only_in_right"
                onlyInRight += 1
            } else if rrows.isEmpty {
                status = "only_in_left"
                onlyInLeft += 1
            } else if lrows[0].cents != rrows[0].cents {
                status = "amount_mismatch"
                amountMismatch += 1
            } else if lrows[0].date != rrows[0].date {
                status = "date_mismatch"
                dateMismatch += 1
            } else {
                matched += 1
                continue
            }
            rows.append(
                GleamFinanceRow(
                    transactionID: id,
                    status: status,
                    leftDate: lrows.first?.date ?? "",
                    rightDate: rrows.first?.date ?? "",
                    leftAmount: lrows.first.map { format($0.cents) } ?? "",
                    rightAmount: rrows.first.map { format($0.cents) } ?? "",
                    leftRow: lrows.first?.row,
                    rightRow: rrows.first?.row
                )
            )
        }

        for invalid in left.invalid + right.invalid {
            rows.append(invalid)
        }

        return GleamFinanceResult(
            leftName: leftName,
            rightName: rightName,
            matched: matched,
            amountMismatch: amountMismatch,
            dateMismatch: dateMismatch,
            onlyInLeft: onlyInLeft,
            onlyInRight: onlyInRight,
            duplicateID: duplicateID,
            leftTotal: format(left.total),
            rightTotal: format(right.total),
            difference: format(right.total - left.total),
            rows: rows
        )
    }

    static func sampleCSV(named name: String) -> String? {
        let base = (name as NSString).deletingPathExtension
        let ext = (name as NSString).pathExtension
        guard let url = Bundle.main.url(forResource: base, withExtension: ext, subdirectory: "Samples")
            ?? Bundle.main.url(forResource: base, withExtension: ext)
        else { return nil }
        return try? String(contentsOf: url, encoding: .utf8)
    }

    private struct Tx {
        var date: String
        var cents: Int64
        var row: Int
    }

    private struct Ledger {
        var byID: [String: [Tx]] = [:]
        var total: Int64 = 0
        var invalid: [GleamFinanceRow] = []
    }

    private static func parse(_ text: String, side: String) throws -> Ledger {
        let lines = text.split(whereSeparator: \.isNewline).map { String($0) }.filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }
        guard let headerLine = lines.first else {
            throw GleamFinanceError.message("\(side)文件是空的。")
        }
        let header = splitCSV(headerLine).map { $0.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() }
        guard let idIndex = index(in: header, aliases: ["transaction_id", "交易流水号", "交易编号", "交易号", "流水号", "单号", "参考号", "凭证号"]),
              let dateIndex = index(in: header, aliases: ["date", "日期", "交易日期", "记账日期", "入账日期", "过账日"])
        else {
            throw GleamFinanceError.message("\(side)文件缺少编号或日期列。")
        }
        let amountIndex = index(in: header, aliases: ["amount", "金额", "交易金额", "发生额", "金额(元)", "金额（元）"])
        let debitIndex = index(in: header, aliases: ["借方", "debit"])
        let creditIndex = index(in: header, aliases: ["贷方", "credit"])
        if amountIndex == nil && debitIndex == nil && creditIndex == nil {
            throw GleamFinanceError.message("\(side)文件缺少金额列。")
        }

        var ledger = Ledger()
        for (offset, line) in lines.dropFirst().enumerated() {
            let rowNumber = offset + 2
            let cols = splitCSV(line)
            func value(_ index: Int?) -> String {
                guard let index, index < cols.count else { return "" }
                return cols[index].trimmingCharacters(in: .whitespacesAndNewlines)
            }
            let id = value(idIndex)
            let dateRaw = value(dateIndex)
            do {
                if id.isEmpty { throw GleamFinanceError.message("编号为空") }
                let date = try normalizeDate(dateRaw)
                let cents: Int64
                if let amountIndex {
                    cents = try parseAmount(value(amountIndex))
                } else {
                    let debit = value(debitIndex)
                    let credit = value(creditIndex)
                    let debitCents = debit.isEmpty ? 0 : try parseAmount(debit)
                    let creditCents = credit.isEmpty ? 0 : try parseAmount(credit)
                    cents = debitCents - creditCents
                }
                ledger.byID[id, default: []].append(Tx(date: date, cents: cents, row: rowNumber))
                ledger.total += cents
            } catch {
                ledger.invalid.append(
                    GleamFinanceRow(
                        transactionID: id.isEmpty ? "第\(rowNumber)行" : id,
                        status: "invalid",
                        leftDate: side == "左侧" ? dateRaw : "",
                        rightDate: side == "右侧" ? dateRaw : "",
                        leftAmount: "",
                        rightAmount: "",
                        leftRow: side == "左侧" ? rowNumber : nil,
                        rightRow: side == "右侧" ? rowNumber : nil
                    )
                )
            }
        }
        if ledger.byID.isEmpty && ledger.invalid.isEmpty {
            throw GleamFinanceError.message("\(side)文件只有表头，没有数据行。")
        }
        return ledger
    }

    private static func index(in header: [String], aliases: [String]) -> Int? {
        let wanted = Set(aliases.map { $0.lowercased() })
        return header.firstIndex { wanted.contains($0) }
    }

    private static func splitCSV(_ line: String) -> [String] {
        var fields: [String] = []
        var current = ""
        var quoted = false
        for char in line {
            if char == "\"" {
                quoted.toggle()
            } else if char == "," && !quoted {
                fields.append(current)
                current = ""
            } else {
                current.append(char)
            }
        }
        fields.append(current)
        return fields
    }

    private static func normalizeDate(_ value: String) throws -> String {
        let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
        let formats = ["yyyy-MM-dd", "yyyy/M/d", "yyyy.M.d", "yyyyMMdd"]
        let parser = DateFormatter()
        parser.locale = Locale(identifier: "en_US_POSIX")
        parser.timeZone = TimeZone(secondsFromGMT: 0)
        for format in formats {
            parser.dateFormat = format
            if let date = parser.date(from: trimmed) {
                parser.dateFormat = "yyyy-MM-dd"
                return parser.string(from: date)
            }
        }
        throw GleamFinanceError.message("日期无法识别")
    }

    private static func parseAmount(_ raw: String) throws -> Int64 {
        var text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if text.isEmpty { throw GleamFinanceError.message("金额为空") }
        var sign: Int64 = 1
        if text.hasPrefix("(") && text.hasSuffix(")") {
            sign = -1
            text = String(text.dropFirst().dropLast())
        }
        text = text.replacingOccurrences(of: ",", with: "")
        guard let value = Decimal(string: text) else {
            throw GleamFinanceError.message("金额无法识别")
        }
        let cents = NSDecimalNumber(decimal: value * 100).int64Value
        return cents * sign
    }

    private static func format(_ cents: Int64) -> String {
        let sign = cents < 0 ? "-" : ""
        let value = abs(cents)
        return "\(sign)\(value / 100).\(String(format: "%02d", value % 100))"
    }
}
