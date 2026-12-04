table = "users"
id = 7

query = <<~SQL
  SELECT *
  FROM #{table}
  WHERE id = #{id}
SQL

legacy = <<-EOS
    keeps leading spaces
    EOS

raw = <<~'RAW'
  no #{interpolation} and no \n escapes
RAW

quoted = <<~"QUOTED"
  tab\there #{id + 1}
QUOTED

def compare(a, b) = [a, b]

compare(<<~FIRST, <<~SECOND)
  first body
FIRST
  second body #{table}
SECOND

shell = <<~`CMD`
  echo hi
CMD

method_on_heredoc = <<~TEXT.lines.map(&:strip)
  one
  two
TEXT

puts query, legacy, raw, quoted, shell, method_on_heredoc
