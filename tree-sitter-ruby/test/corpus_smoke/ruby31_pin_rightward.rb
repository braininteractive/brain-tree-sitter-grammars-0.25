# Ruby 3.1: pin expressions; rightward assignment and boolean `in`.
expected = 5
@limit = 10
$global = :g

case [5, 10, 15]
in [^expected, ^@limit, ^(expected * 3)]
  puts "pins matched"
end

case {count: 6}
in {count: ^(expected + 1)}
  puts "count"
end

case :g
in ^$global
  puts "global pin"
end

config = {db: {user: "admin", port: 5432}}
config => {db: {user:, port:}}
puts user, port

result = [1, [2, 3]]
result => [a, [b, *c]]

if config in {db: {port: Integer}}
  puts "has port"
end

valid = 42 in Integer | Float
p valid, a, b, c
