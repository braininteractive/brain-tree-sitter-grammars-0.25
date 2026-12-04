"""global / nonlocal, type hints everywhere, lambdas."""
from __future__ import annotations

from typing import Any, ClassVar, Final, Literal, Optional, Protocol

counter: int = 0
MAX: Final = 10
Mode = Literal["r", "w"]


def bump() -> int:
    global counter
    counter += 1
    return counter


def make_counter(start: int = 0):
    count = start

    def inc(step: int = 1) -> int:
        nonlocal count
        count += step
        return count

    return inc


class Shape(Protocol):
    sides: ClassVar[int]

    def area(self) -> float: ...


def lookup(key: str, table: dict[str, int] | None = None) -> int | None:
    table = table or {}
    return table.get(key)


def apply(func: callable[[int], int] | None, *values: int, **opts: Any) -> list[int]:
    fn = func or (lambda x: x)
    return list(map(fn, values))


square = lambda x: x * x
add = lambda a, b=1, *rest, key=None, **kw: a + b
noop = lambda: None
opt: Optional[str] = None
pairs: list[tuple[str, int]] = sorted({"a": 1}.items(), key=lambda kv: (-kv[1], kv[0]))
x: int
y: "str | None" = None
print(bump(), make_counter()(2), lookup("a"), apply(None, 1, 2), square(3), add(1), noop(), pairs)
