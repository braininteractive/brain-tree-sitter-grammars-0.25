// Expression patterns, catch clauses and for-in with `try`.

func bucket(_ n: Int) -> String {
    switch n {
    case .min..<0:
        return "negative"
    case 0:
        return "zero"
    case 1 ... .max:
        return "positive"
    default:
        return "unreachable"
    }
}

func handle(_ result: Result<(Int, Int), Error>) {
    switch result {
    case let .success((first, second)):
        print(first, second)
    case .failure(let error):
        print(error)
    }
}

func load() async {
    do {
        for try await line in try openStream().lines {
            print(line)
        }
    } catch let error as URLError where error.code == .timedOut {
        retry()
    } catch {
        print(error)
    }
}

func split(_ value: Parsed) -> (String, String) {
    var prefix = ""
    var suffix = ""
    switch value {
    case let .pair(head, tail):
        prefix = head
        suffix = tail
    case .single(let only):
        prefix = only
    }
    return (prefix, suffix)
}
