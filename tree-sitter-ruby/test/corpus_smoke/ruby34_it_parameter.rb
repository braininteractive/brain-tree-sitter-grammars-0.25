# frozen_string_literal: true

# Ruby 3.4: `it` refers to the first block parameter.
names = %w[alice bob carol]

upper = names.map { it.upcase }
lengths = names.to_h { [it, it.length] }
names.each do
  puts "name: #{it}"
end
evens = (1..10).select { it.even? }
sum = [1, 2, 3].sum { it * it }
nested = [[1, 2], [3]].map { it.map { |x| x + 1 } }
sorted = names.sort_by { -it.size }

# `it` is still an ordinary local/method name outside of blocks.
def it = "the method"
p upper, lengths, evens, sum, nested, sorted, it
