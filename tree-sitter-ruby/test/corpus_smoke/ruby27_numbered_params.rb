# Ruby 2.7: numbered block parameters.
pairs = {a: 1, b: 2}

doubled = [1, 2, 3].map { _1 * 2 }
formatted = pairs.map { "#{_1}=#{_2}" }
sorted = [[2, "b"], [1, "a"]].sort_by { _1 }
added = [[1, 2], [3, 4]].map { _1 + _2 }
filtered = (1..20).filter_map { _1 * 3 if _1.odd? }
pairs.each_with_index { puts "#{_1.inspect} at #{_2}" }

p doubled, formatted, sorted, added, filtered
