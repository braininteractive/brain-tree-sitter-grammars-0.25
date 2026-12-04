# Ruby 3.2: Data.define; refinements.
Point = Data.define(:x, :y) do
  def +(other) = with(x: x + other.x, y: y + other.y)

  def to_s = "(#{x}, #{y})"
end

Money = Data.define(:amount, :currency)
origin = Point.new(x: 0, y: 0)
moved = origin.with(x: 3)
p origin + moved, Money.new(10, "EUR")

module StringRefinements
  refine String do
    def shout = upcase + "!"

    def palindrome?
      self == reverse
    end
  end

  refine Integer do
    def minutes = self * 60
  end
end

using StringRefinements

puts "hello".shout, "racecar".palindrome?, 5.minutes
