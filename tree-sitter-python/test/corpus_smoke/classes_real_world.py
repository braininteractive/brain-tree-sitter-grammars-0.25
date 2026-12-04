"""Ordinary real-world module: imports, dataclasses, context managers."""
from __future__ import annotations

import logging
import os.path as osp
import sys
from collections import defaultdict
from dataclasses import dataclass, field
from enum import Enum, auto
from pathlib import Path

from . import sibling
from .. import parent  # noqa: F401
from .pkg.module import (
    alpha,
    beta as b,
)

__all__ = ["Config", "Level", "main"]

log = logging.getLogger(__name__)


class Level(Enum):
    LOW = auto()
    HIGH = auto()


@dataclass(frozen=True, slots=True)
class Config:
    root: Path
    tags: list[str] = field(default_factory=list)
    level: Level = Level.LOW

    def __post_init__(self) -> None:
        assert self.root, "root required"

    def __repr__(self) -> str:
        return f"Config({self.root!s})"


class Base:
    def __init__(self, *args, **kwargs) -> None:
        super().__init__()
        self.args = args


class Child(Base, metaclass=type):
    def __init__(self, value: int) -> None:
        super().__init__(value)
        self.value = value
        del self.args


def main(argv: list[str] | None = None) -> int:
    argv = argv if argv is not None else sys.argv[1:]
    counts: defaultdict[str, int] = defaultdict(int)
    for arg in argv:
        counts[arg] += 1
    with open(osp.join("a", "b"), "w") as out, open("log.txt") as log_file:
        out.write(log_file.read())
    for i, (name, count) in enumerate(sorted(counts.items())):
        if count > 1:
            continue
        elif count == 0:
            break
        else:
            log.info("%d %s", i, name)
    else:
        pass
    while False:
        pass
    x = 1 if argv else 0
    y = not x and x or -x
    z = x << 2 | x >> 1 & ~x ^ 3
    w = x ** 2 // 3 % 4 @ 1 if False else 0
    assert 0 <= x < 10 != 11, "range"
    print(alpha, b, sibling, Child(1), Config(Path(".")), y, z, w, file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
