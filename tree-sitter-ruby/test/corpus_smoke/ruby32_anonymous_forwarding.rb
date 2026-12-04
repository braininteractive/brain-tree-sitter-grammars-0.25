# Ruby 3.2: anonymous rest and keyword-rest forwarding; Ruby 2.7+ `...`.
class Proxy
  def initialize(target)
    @target = target
  end

  def call(*, **, &) = @target.call(*, **, &)

  def splat_only(*) = forward(*)

  def kwargs_only(**) = forward(**)

  def forward_all(...) = @target.public_send(:run, ...)

  def leading(first, ...)
    log(first)
    @target.run(first, ...)
  end

  def array_and_hash(*)
    list = [*]
    opts = {**{}}
    [list, opts]
  end

  def method_missing(name, *args, **kwargs, &block)
    return super unless @target.respond_to?(name)

    @target.public_send(name, *args, **kwargs, &block)
  end

  def respond_to_missing?(name, include_private = false) = @target.respond_to?(name) || super
end
