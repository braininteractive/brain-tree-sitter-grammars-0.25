# Modules, mixins, classes, visibility and accessors.
require "json"
require_relative "support/helper"

module Greeting
  DEFAULT = "Hello"

  def self.included(base)
    base.extend(ClassMethods)
  end

  module ClassMethods
    def greeting_prefix = DEFAULT
  end

  def greet = "#{self.class.greeting_prefix}, #{name}"
end

module Comparable2
  include Comparable
end

class Person
  include Greeting
  extend Forwardable
  prepend Module.new

  attr_accessor :name, :age
  attr_reader :id
  attr_writer :nickname

  @@count = 0
  VERSION = "1.0".freeze

  def_delegators :@tags, :size, :each

  def initialize(name, age = 0, *tags, id: nil, **meta)
    @name = name
    @age = age
    @tags = tags
    @id = id || (@@count += 1)
    @meta = meta
  end

  def <=>(other)
    age <=> other.age
  end

  def to_h = {name:, age:}

  class << self
    def build(**attrs) = new(attrs.fetch(:name), **attrs.slice(:id))
  end

  protected

  def secret = @meta

  private

  def internal
    self.class::VERSION
  end

  private_constant :VERSION
end

class Admin < Person
  alias_method :full_name, :name
  alias display name

  def greet
    super + " (admin)"
  end
end

module Outer
  module Inner
    class Thing; end
  end
end

thing = Outer::Inner::Thing.new
admin = Admin.new("root", 40, :ops, id: 1)
admin.age += 1
admin.name ||= "fallback"
puts admin.greet, thing, JSON.generate(admin.to_h), defined?(admin), Person.instance_methods(false)
