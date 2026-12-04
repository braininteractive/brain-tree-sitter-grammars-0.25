# Ruby 3.1: hash shorthand and anonymous block forwarding.
x = 1
y = 2
name = "point"

point = {x:, y:}
labelled = {name:, x:, y:, z: 3}
build(x:, y:)
render name:, x:

def build(x:, y:) = {x:, y:}

def render(name:, **opts) = "#{name} #{opts}"

def each_item(&) = items.each(&)

def wrap(&)
  inner(&)
end

Struct.new(:x, :y, keyword_init: true).new(x:, y:)
