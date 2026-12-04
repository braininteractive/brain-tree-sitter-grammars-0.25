"""Structural pattern matching (Python 3.10+)."""
from dataclasses import dataclass


@dataclass
class Point:
    x: int
    y: int


def describe(command: object) -> str:
    match command:
        case []:
            return "empty"
        case [single]:
            return f"one: {single}"
        case [first, *rest] if len(rest) > 2:
            return "long"
        case ("go" | "move", direction):
            return f"go {direction}"
        case Point(x=0, y=0):
            return "origin"
        case Point(x=0, y=y) | Point(x=y, y=0):
            return f"axis {y}"
        case Point(x, y) as point if x == y:
            return f"diagonal {point}"
        case {"action": "quit", **rest}:
            return f"quit {rest}"
        case {"action": str(action), "args": [*args]}:
            return f"{action} {args}"
        case int(n) | float(n) if n < 0:
            return "negative"
        case -1 | 0 | 1.5 | 2j | "text" | b"bytes" | None | True | False:
            return "literal"
        case Color.RED:
            return "red"
        case _:
            return "unknown"


match = 1
case = 2
print(describe(Point(1, 1)), match, case)
