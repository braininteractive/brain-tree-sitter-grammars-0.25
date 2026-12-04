# Ruby 3.0: endless method definitions; 3.1: command-call bodies.
class Vector
  attr_reader :x, :y

  def initialize(x, y) = (@x, @y = x, y)

  def sq(x) = x * x
  def length = Math.sqrt(sq(x) + sq(y))
  def +(other) = Vector.new(x + other.x, y + other.y)
  def ==(other) = other.is_a?(Vector) && x == other.x && y == other.y
  def to_s = "(#{x}, #{y})"
  def zero? = x.zero? && y.zero?
  def self.origin = new(0, 0)
  def self.[](x, y) = new(x, y)
  def inspect = "#<Vector #{self}>" rescue "#<Vector>"

  # Command-call bodies (no parentheses around the arguments).
  def show = puts to_s
  def greet(name) = puts "Hello, #{name}"
  def log(msg) = logger.info "vector: #{msg}"
  def self.build(x, y) = new x, y
end

p Vector.origin, Vector[1, 2].length
