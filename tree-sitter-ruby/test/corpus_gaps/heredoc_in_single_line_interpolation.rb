# Known gap: a heredoc started inside a one-line interpolation of another heredoc's body. Its
# body starts on the next line of the outer body; the scanner reads it to the end of the file.
text = <<~OUTER
  before #{<<~INNER} after
    inner line
  INNER
  last line
OUTER
puts text
