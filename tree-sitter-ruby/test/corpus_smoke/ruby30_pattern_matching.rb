# Ruby 3.0+: case/in pattern matching.
def classify(value)
  case value
  in []
    :empty
  in [Integer => only]
    "one #{only}"
  in [Integer, Integer] | [Float, Float] => pair
    "pair #{pair}"
  in [first, *rest] if rest.size > 2
    "long starting with #{first}"
  in [*, :needle, *post]
    "found needle before #{post}"
  in {name: String => name, age: Integer => age} unless age < 0
    "#{name} is #{age}"
  in {type: :circle, radius:}
    "circle #{radius}"
  in {status: "ok" | "success", **nil}
    :ok
  in {data: {items: [_, *]}, **rest}
    "items #{rest}"
  in Point(x:, y:)
    "point #{x},#{y}"
  in Point[x, y]
    "point #{x} #{y}"
  in 0..9 | 10..99
    :number
  in (100...)
    :number
  in String | Symbol => text if text.empty?
    :blank
  in nil
    :nothing
  else
    :unknown
  end
end

case {user: {role: "admin", id: 7}}
in {user: {role: "admin", id:}}
  puts "admin #{id}"
end
