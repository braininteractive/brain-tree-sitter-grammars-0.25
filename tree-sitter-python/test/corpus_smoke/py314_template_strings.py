"""PEP 750 template strings (Python 3.14)."""
from string.templatelib import Interpolation, Template

name = "World"
width = 10

greeting: Template = t"Hello {name}!"
raw_one = rt"C:\path\{name}\file"
raw_two = tr"no escapes \n here {name}"
upper_raw = Rt"{name}" + tR"{name}" + T"{name}"
triple = t"""
Dear {name},
  total: {width * 2:>{width}}
"""
debug = t"{name=}"
converted = t"{name!r:^20}"
nested = t"{t"{name}"}"


def render(template: Template) -> str:
    parts: list[str] = []
    for item in template:
        match item:
            case str() as text:
                parts.append(text)
            case Interpolation(value, expression, conversion, format_spec):
                parts.append(format(value, format_spec))
    return "".join(parts)


def html(template: Template) -> str:
    return "".join(
        part if isinstance(part, str) else escape(str(part.value))
        for part in template
    )


print(render(greeting))
print(html(t"<p>{name}</p>"))
