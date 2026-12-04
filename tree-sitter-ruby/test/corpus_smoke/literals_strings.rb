# encoding: utf-8
name = "Ruby"
single = 'single \'quoted\' no #{interp}'
double = "double \"quoted\" tab\t newline\n unicode é \u{1F600} hex \x41 octal \101"
interp = "Hello, #{name}! #{1 + 2} #@ivar #$stdout"
chars = ?a + ?\n
words = %w[alpha beta gamma]
interp_words = %W[#{name} lang]
symbols = %i[one two three]
interp_symbols = %I[sym_#{name}]
quoted = %q(single 'quoted' (nested))
double_quoted = %Q{double "#{name}"}
bare_percent = %(also a string #{name})
regex = /\A(?<word>\w+)\s+#{name}\z/i
percent_regex = %r{path/#{name}/\d+}x
shell = `echo #{name}`
percent_shell = %x(ls -la)
sym = :plain
quoted_sym = :"dynamic #{name}"
single_sym = :'with spaces'
operator_sym = :+
setter_sym = :name=
hash = {"string" => 1, sym: 2, "quoted key": 3, :old => 4}
numbers = [1_000, 0x1F, 0b1010, 0o17, 1.5e3, 3r, 2i, 1.5r]
range = (1..10).step(2)
endless = (1..)
beginless = (..5)
concat = "adjacent " "strings"
p name, single, double, interp, chars, words, interp_words, symbols, interp_symbols
p quoted, double_quoted, bare_percent, regex, percent_regex, shell, percent_shell
p sym, quoted_sym, single_sym, operator_sym, setter_sym, hash, numbers, range, endless, beginless, concat
