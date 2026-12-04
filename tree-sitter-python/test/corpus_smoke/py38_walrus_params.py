"""Walrus operator, positional-only and keyword-only parameters."""
import re


def clamp(value, /, low=0, high=100, *, strict=False, **options):
    if strict and (n := len(options)) > 0:
        raise ValueError(f"unexpected options: {n}")
    return max(low, min(value, high))


def pos_only(a, b, /):
    return a + b


def kw_only(*, key: str, default: int | None = None) -> int | None:
    return default


def everything(a, b=2, /, c=3, *args, d, e=5, **kwargs):
    return a, b, c, args, d, e, kwargs


pattern = re.compile(r"(\d+)")
if (match := pattern.search("abc 123")) is not None:
    print(match.group(1))

while (chunk := input()) != "quit":
    print(chunk)

values = [y for x in range(10) if (y := x * x) > 10]
print(clamp(150, high=120, strict=False), pos_only(1, 2), kw_only(key="k"))
