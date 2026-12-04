# begin/rescue/else/ensure/retry and custom errors.
class AppError < StandardError
  def initialize(msg = "app failed")
    super
  end
end

class NetworkError < AppError; end

def fetch(url, attempts: 3)
  tries = 0
  begin
    tries += 1
    connect(url)
  rescue NetworkError, Timeout::Error => e
    warn "retry #{tries}: #{e.message}"
    retry if tries < attempts
    raise
  rescue AppError
    nil
  rescue => e
    raise AppError, "unexpected: #{e.class}"
  else
    :ok
  ensure
    disconnect
  end
end

def guarded
  yield
rescue ArgumentError => error
  puts error.full_message
  :argument
ensure
  puts "always"
end

value = Integer("x") rescue 0
raise NetworkError unless value
catch(:done) do
  10.times { |i| throw :done if i == 3 }
end
