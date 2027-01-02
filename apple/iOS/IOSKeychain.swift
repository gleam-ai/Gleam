import Foundation
import Security

enum IOSKeychain {
    static let service = "ai.gleam.ios"

    static func save(_ value: String, account: String) throws {
        try GleamKeychain.save(value, service: service, account: account)
    }

    static func read(account: String) -> String? {
        GleamKeychain.read(service: service, account: account)
    }
}
