"""Decorators, including arbitrary expressions (PEP 614)."""
import functools
from typing import Callable, ParamSpec, TypeVar

P = ParamSpec("P")
R = TypeVar("R")

buttons = [lambda f: f, lambda f: f]
registry: dict[str, Callable[..., object]] = {}


def logged(func: Callable[P, R]) -> Callable[P, R]:
    @functools.wraps(func)
    def wrapper(*args: P.args, **kwargs: P.kwargs) -> R:
        print(f"calling {func.__name__}")
        return func(*args, **kwargs)

    return wrapper


def register(name: str):
    def decorator(func):
        registry[name] = func
        return func

    return decorator


@buttons[0]
@(lambda f: f)
@registry.get("missing", lambda f: f)
@register("hello")
@logged
def hello(name: str = "world") -> str:
    return f"hello {name}"


class Service:
    @property
    def name(self) -> str:
        return self._name

    @name.setter
    def name(self, value: str) -> None:
        self._name = value

    @staticmethod
    def version() -> str:
        return "1.0"

    @classmethod
    def create(cls) -> "Service":
        return cls()

    @functools.cache
    def compute(self, n: int) -> int:
        return n * n
