// Generic constraints, value generics and parameter packs.

typealias IdentifiedRows<R: Row> = Rows<R.ID, R>
where R.ID: Hashable

extension Ring {
    public typealias Window<Bound> = Range<Bound> where Bound: Strideable, Bound.Stride: SignedInteger
}

protocol Storage {
    associatedtype Reader: Readable
    associatedtype Writer: Writable
    associatedtype Handle: FileHandle
    where
        Handle.Reader == Reader,
        Handle.Writer == Writer
}

struct Grid<Element> {
    var cells: InlineArray<9, Element>

    init<C: Collection>(_ source: C)
    where
        C.Element == Element,
        C.Index == Int
    {
        cells = InlineArray(repeating: source[0])
    }
}

func zipAll<each T>(_ value: repeat each T) -> (repeat each T) {
    (repeat each value)
}

struct Bytes {
    @_specialize(where T == UInt8)
    func sum<T: BinaryInteger>(_ values: [T]) -> T {
        values.reduce(0, +)
    }

    var span: RawSpan {
        @_lifetime(borrow self)
        borrowing get {
            storage.span
        }
    }

    @_lifetime(self: copy self)
    mutating func extend(by other: Bytes) {}
}
