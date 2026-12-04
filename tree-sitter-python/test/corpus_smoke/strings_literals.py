#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Module docstring.

Covers every string prefix, escapes and numeric literals.
"""

single = 'single \'quoted\''
double = "double \"quoted\"\ttab\nnewline"
escapes = "\\ \a \b \f \r \v \0 \x41 \101 \u00e9 \U0001F600 \N{BULLET}"
raw = r"\d+\s*\\"
raw_upper = R'C:\temp'
unicode = u"legacy unicode"
bytes_ = b"\x00\xff bytes"
raw_bytes = rb"\x00 raw" + Rb"x" + bR"y" + BR"z"
triple_single = '''multi
line'''
triple_double = """also
multi "line" """
implicit = ("concatenated "
            "across lines "
            f"with {single}")
continued = "first" \
    "second"

integer = 1_000_000
hexa = 0xFF_FF
octal = 0o755
binary = 0b1010
floating = 1.5e-3
imaginary = 3j + 2.5J
ellipsis = ...


def documented(x):
    """Function docstring with escapes \t and quotes "inside"."""
    # a line comment
    return x  # trailing comment


class Documented:
    '''Class docstring in single quotes.'''

    attr = None
    """Attribute docstring."""
