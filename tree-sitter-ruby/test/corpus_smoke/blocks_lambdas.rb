# Blocks, procs, lambdas and safe navigation.
square = ->(x) { x * x }
add = lambda { |a, b = 1| a + b }
multi = ->(a, *rest, b:, c: 3, **opts, &blk) do
  a + b + c
end
noop = -> {}
counter = proc { |n| n.to_i + 1 }
legacy = Proc.new { |*args| args.size }

[1, 2, 3].each { |n| puts n }
[1, 2, 3].each_with_object([]) do |n, acc|
  acc << n * 2
end
{a: 1}.each { |(key, value)| p key, value }
[[1, [2, 3]]].each { |a, (b, c)| p a, b, c }
result = [3, 1, 2].sort { |a, b| b <=> a }.map(&:to_s).join(", ")
block_local = [1].map { |x; tmp| tmp = x }

user = nil
name = user&.profile&.name
length = user&.name&.length || 0
user&.save!

def yielder
  return enum_for(:yielder) unless block_given?

  yield 1, 2
end

yielder { |a, b| p a + b }
p square.(3), square[4], add.call(1), multi.(1, b: 2), noop.(), counter.(1), legacy.(1, 2)
p result, block_local, name, length
