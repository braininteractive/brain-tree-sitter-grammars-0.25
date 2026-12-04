"""Exception groups, except*, star-expressions in subscripts (3.11)."""
from typing import Generic, TypeVarTuple

Ts = TypeVarTuple("Ts")


class Array(Generic[*Ts]):
    def __getitem__(self, key):
        return key


def shapes(arr: Array[int, *Ts], idx: tuple[*Ts]) -> None:
    dims = (1, 2)
    print(arr[*dims], arr[0, *dims], arr[*dims, 3])


def run() -> None:
    try:
        raise ExceptionGroup(
            "many",
            [ValueError("v"), TypeError("t"), OSError("o")],
        )
    except* ValueError as group:
        print("values:", group.exceptions)
    except* (TypeError, KeyError):
        print("types")
    except* OSError:
        raise
    else:
        pass
    finally:
        print("cleanup")


def reraise(err: Exception) -> None:
    raise RuntimeError("wrapped") from err


try:
    reraise(ValueError())
except RuntimeError as exc:
    exc.add_note("context")
    raise exc from None
