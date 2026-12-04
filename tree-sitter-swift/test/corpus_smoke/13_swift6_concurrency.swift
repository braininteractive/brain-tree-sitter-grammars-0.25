// Swift 6 concurrency and ownership.

public struct UniqueBuffer: ~Copyable {
    private var storage: [UInt8]

    public init(capacity: Int) {
        storage = []
        storage.reserveCapacity(capacity)
    }

    public consuming func finish() -> [UInt8] {
        let result = storage
        discard self
        return result
    }

    public borrowing func count() -> Int {
        storage.count
    }
}

enum ParseError: Error {
    case truncated
    case invalid(String)
}

func decode(_ bytes: [UInt8]) throws(ParseError) -> Int {
    guard let first = bytes.first else { throw .truncated }
    return Int(first)
}

func runDetached<R: Sendable>(
    isolation: isolated (any Actor)? = #isolation,
    _ operation: () async throws -> sending R
) async rethrows -> R {
    try await operation()
}

final class Counter: @unchecked Sendable {
    nonisolated(unsafe) static var shared = Counter()
    private nonisolated(unsafe) var value = 0

    func increment() -> Int {
        nonisolated(unsafe) var local = value
        local += 1
        value = local
        return value
    }
}

func transfer(_ value: sending Counter) -> Counter {
    let moved = consume value
    return moved
}

package actor Cache {
    private var entries: [String: Int] = [:]

    package func value(for key: String) -> Int? {
        entries[key]
    }
}

func finished(_ completion: (Result<Void, any Error>) -> Void) {
    completion(.success(()))
    return ()
}
