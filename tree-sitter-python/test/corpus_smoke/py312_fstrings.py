"""PEP 701 f-strings (Python 3.12+)."""
data = {"key": "value", "n": 3}
items = ["a", "b"]
width = 12
precision = 3
value = 3.14159

same_quotes = f"{data["key"]}"
nested_same = f"{f"{f"{data["n"]}"}"}"
multi_line = f"total: {
    data["n"]  # inline comment inside the replacement field
    + len(items)
}"
debug = f"{value=}"
debug_spec = f"{value = :.2f}"
conversion = f"{items!r:>{width}}"
nested_spec = f"{value:{width}.{precision}f}"
backslash = f"{'\n'.join(items)}"
lambda_in = f"{(lambda x: x * 2)(3)}"
dict_comp = f"{ {k: v for k, v in data.items()} }"
escaped_braces = f"{{literal}} {value}"
raw_f = rf"\d+ {value}"
bytes_like = fr"{width}\t"
triple = f"""
name: {data["key"]!s}
items: {", ".join(items)}
"""

print(f"{value!r:>{width}}")
print(f"{'nested ' + f'{width:03d}'}")
