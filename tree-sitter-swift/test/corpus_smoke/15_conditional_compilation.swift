// Conditional compilation in declarations, attributes and switches.

#if (compiler(<6.1) && !os(WASI)) || (compiler(>=6.1) && _runtime(_multithreaded))
let supportsThreads = true
#elseif hasFeature(StrictConcurrency)
let supportsThreads = false
#else
let supportsThreads = false
#endif

final class Lock {
    #if canImport(Darwin)
    private let handle = OSLock()
    #elseif canImport(Glibc)
    private let handle = PthreadLock()
    #else
    #error("No lock on this platform.")
    #endif

    #if !DEBUG
    @exclusivity(unchecked)
    #endif
    @usableFromInline var holder: Int = 0
}

@available(macOS 10.15, *)
#if compiler(>=6.2)
@available(*, deprecated, message: "Use the async variant.")
#endif
@inlinable
public func legacyWork() {}

struct Feature {
    #if FAST_PATH
    @available(*, deprecated)
    #else
    @available(iOS, deprecated: 100)
    #endif
    public func run() {}
}

enum Socket {
    case tcp
    #if os(Linux)
    case vsock
    #endif
}

func describe(_ socket: Socket, _ option: Any) -> Int {
    switch socket {
    #if os(Linux)
    case .vsock:
        return 2
    #endif
    case .tcp:
        break
    }

    switch option {
    case is Int:
        #if os(Windows)
        fallthrough
        #else
        return 1
        #endif
    default:
        return 0
    }
}
