"""PEP 696 type parameter defaults (Python 3.13)."""
from collections.abc import Callable


class Box[T = int]:
    def __init__(self, value: T) -> None:
        self.value = value


class Mapping[K: str = str, V = K]:
    pass


class Bound[T: (int, str) = int, U = list[T]]:
    pass


class Variadic[*Ts = *tuple[int, str]]:
    pass


class Spec[**P = [int, str]]:
    call: Callable[P, None]


def make[T = float](value: T) -> Box[T]:
    return Box(value)


type Result[T, E = Exception] = tuple[T, None] | tuple[None, E]
type Callback[**P = ..., R = None] = Callable[P, R]

box: Box = Box(1)
