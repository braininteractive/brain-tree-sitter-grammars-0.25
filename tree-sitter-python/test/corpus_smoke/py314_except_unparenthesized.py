"""PEP 758: except/except* without parentheses (Python 3.14)."""
import json


def load(path: str) -> dict | None:
    try:
        with open(path) as handle:
            return json.load(handle)
    except FileNotFoundError, PermissionError:
        return None
    except ValueError, TypeError, KeyError:
        raise
    except (OSError, EOFError) as exc:
        print(f"io error: {exc}")
        return None
    else:
        print("loaded")
    finally:
        print("done")


def gather() -> None:
    try:
        raise ExceptionGroup("batch", [ValueError(1), TypeError(2)])
    except* ValueError, TypeError:
        print("value or type")
    except* (KeyError, IndexError) as group:
        for exc in group.exceptions:
            print(exc)


try:
    load("config.json")
except Exception:
    pass
