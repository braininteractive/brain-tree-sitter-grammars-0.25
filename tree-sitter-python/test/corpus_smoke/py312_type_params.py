"""PEP 695 type parameter syntax (Python 3.12)."""
from collections.abc import Callable, Iterable


def first[T](items: Iterable[T]) -> T | None:
    for item in items:
        return item
    return None


def identity[T](x: T) -> T:
    return x


def bounded[T: (int, str), U: Callable[..., int]](a: T, b: U) -> T:
    return a


class Stack[T]:
    def __init__(self) -> None:
        self._items: list[T] = []

    def push(self, item: T) -> None:
        self._items.append(item)

    def pop(self) -> T:
        return self._items.pop()


class Registry[K: str, *Ts, **P]:
    handlers: dict[K, Callable[P, tuple[*Ts]]]


type Alias[T] = list[T]
type Pair[K, V] = tuple[K, V]
type Json = dict[str, "Json"] | list["Json"] | str | int | float | bool | None
type Handler[**P] = Callable[P, None]

stack: Stack[int] = Stack()
stack.push(1)
