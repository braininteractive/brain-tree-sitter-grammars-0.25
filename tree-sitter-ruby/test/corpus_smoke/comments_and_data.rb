#!/usr/bin/env ruby
# frozen_string_literal: true
# encoding: utf-8
# warn_indent: true

=begin
This is a block comment.
It can span many lines: def not_code; end
=end

# A regular comment before code.
class Report # trailing comment after class
  # Comment inside a class body.
  def lines
    DATA.each_line.map(&:chomp) # comment after code
  end
end

=begin extra text
another embedded document
=end

if __FILE__ == $PROGRAM_NAME
  puts Report.new.lines.inspect
end

__END__
first data line
second data line #{not interpolated}
