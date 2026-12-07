================================================================================
Former spelling of do after contracts
================================================================================

int half(int x)
in { assert(x >= 0); }
body { return x / 2; }

void f(Request req)
{
    auto body = req.body;
    body.length++;
}

--------------------------------------------------------------------------------

(source_file
  (function_declaration
    (type
      (int))
    (identifier)
    (parameters
      (parameter
        (type
          (int))
        (identifier)))
    (function_body
      (in_statement
        (in)
        (block_statement
          (expression_statement
            (expression_list
              (assert_expression
                (assert)
                (assert_arguments
                  (expression
                    (binary_expression
                      (rel_expression
                        (identifier)
                        (int_literal))))))))))
      (do)
      (block_statement
        (return_statement
          (return)
          (expression
            (binary_expression
              (mul_expression
                (identifier)
                (int_literal))))))))
  (function_declaration
    (type
      (void))
    (identifier)
    (parameters
      (parameter
        (type
          (identifier))
        (identifier)))
    (function_body
      (block_statement
        (auto_declaration
          (storage_class
            (auto))
          variable: (identifier)
          value: (property_expression
            (identifier)
            (identifier)))
        (expression_statement
          (expression_list
            (postfix_expression
              (property_expression
                (identifier)
                (identifier)))))))))

================================================================================
Runtime type names used as names
================================================================================

enum Kind { null_, string, array }

enum Old { Text = string }

struct Token(string) if (is(string == char[])) {}

void f(Kind k)
{
    with (Kind) switch (k) { case null_, string: break; default: }
    string = string[1 .. $];
    auto string = text();
    enum empty = size_t[].init;
    auto zero = ptrdiff_t[4].init;
    auto n = size_t.max;
}

--------------------------------------------------------------------------------

(source_file
  (enum_declaration
    (enum)
    (identifier)
    (enum_member
      (identifier))
    (enum_member
      (identifier))
    (enum_member
      (identifier)))
  (enum_declaration
    (enum)
    (identifier)
    (enum_member
      (identifier)
      (identifier)))
  (struct_declaration
    (struct)
    (identifier)
    (template_parameters
      (template_parameter
        (identifier)))
    (constraint
      (if)
      (expression
        (is_expression
          (is)
          (type
            (string))
          (type_specialization
            (type
              (char))))))
    (aggregate_body))
  (function_declaration
    (type
      (void))
    (identifier)
    (parameters
      (parameter
        (type
          (identifier))
        (identifier)))
    (function_body
      (block_statement
        (with_statement
          (with)
          (expression
            (identifier))
          (scope_statement
            (switch_statement
              (switch)
              (expression
                (identifier))
              body: (scope_statement
                (block_statement
                  (case_statement
                    (case)
                    (expression_list
                      (identifier)
                      (identifier))
                    (break_statement
                      (break)))
                  (case_statement
                    (default)))))))
        (expression_statement
          (expression_list
            (assignment_expression
              (identifier)
              (index_expression
                (identifier)
                (index
                  (expression
                    (int_literal))
                  (expression
                    (dollar)))))))
        (auto_declaration
          (storage_class
            (auto))
          variable: (identifier)
          value: (call_expression
            (identifier)
            (named_arguments)))
        (manifest_constant
          (enum)
          (manifest_declarator
            (identifier)
            (property_expression
              (index_expression
                (identifier))
              (identifier))))
        (auto_declaration
          (storage_class
            (auto))
          variable: (identifier)
          value: (property_expression
            (index_expression
              (identifier)
              (index
                (expression
                  (int_literal))))
            (identifier)))
        (auto_declaration
          (storage_class
            (auto))
          variable: (identifier)
          value: (primary_expression
            (size_t)
            (identifier)))))))

================================================================================
Named arguments in attributes
================================================================================

@Option(required: true, name: "level") int level;

void f(@Arg(position: 0) string path) {}

--------------------------------------------------------------------------------

(source_file
  (variable_declaration
    (storage_class
      (at_attribute
        (identifier)
        (arguments
          (named_argument
            (identifier)
            (expression
              (true)))
          (named_argument
            (identifier)
            (expression
              (string_literal
                (quoted_string)))))))
    (type
      (int))
    (declarator
      (identifier)))
  (function_declaration
    (type
      (void))
    (identifier)
    (parameters
      (parameter
        (parameter_attribute
          (at_attribute
            (identifier)
            (arguments
              (named_argument
                (identifier)
                (expression
                  (int_literal))))))
        (type
          (string))
        (identifier)))
    (function_body
      (block_statement))))

================================================================================
Number followed by a name in a token string
================================================================================

enum script = q{ x = 0o17 + 0b1; margin: 10pt; };

--------------------------------------------------------------------------------

(source_file
  (manifest_constant
    (enum)
    (manifest_declarator
      (identifier)
      (string_literal
        (token_string
          (identifier)
          (int_literal)
          (identifier)
          (int_literal)
          (identifier)
          (int_literal)
          (identifier))))))

================================================================================
Declaration as a switch condition
================================================================================

int f(Reader r)
{
    switch (auto c = r.next()) { default: return c; }
    final switch (const k = r.kind) { case Kind.a: break; }
    while (auto line = r.line()) {}
    return 0;
}

--------------------------------------------------------------------------------

(source_file
  (function_declaration
    (type
      (int))
    (identifier)
    (parameters
      (parameter
        (type
          (identifier))
        (identifier)))
    (function_body
      (block_statement
        (switch_statement
          (switch)
          (if_condition
            (auto)
            (identifier)
            (expression
              (call_expression
                (type
                  (identifier)
                  (identifier))
                (named_arguments))))
          body: (scope_statement
            (block_statement
              (case_statement
                (default)
                (return_statement
                  (return)
                  (expression
                    (identifier)))))))
        (final_switch_statement
          (final)
          (switch_statement
            (switch)
            (if_condition
              (type_ctor
                (const))
              (identifier)
              (expression
                (property_expression
                  (identifier)
                  (identifier))))
            body: (scope_statement
              (block_statement
                (case_statement
                  (case)
                  (expression_list
                    (property_expression
                      (identifier)
                      (identifier)))
                  (break_statement
                    (break)))))))
        (while_statement
          (while)
          (if_condition
            (auto)
            (identifier)
            (expression
              (call_expression
                (type
                  (identifier)
                  (identifier))
                (named_arguments))))
          body: (scope_statement
            (block_statement)))
        (return_statement
          (return)
          (expression
            (int_literal)))))))

================================================================================
Attribute made of one template argument
================================================================================

@"parses empty input" unittest {}
@1 @true @int int counter;

--------------------------------------------------------------------------------

(source_file
  (unittest_declaration
    (at_attribute
      (string_literal
        (quoted_string)))
    (unittest)
    (block_statement))
  (variable_declaration
    (at_attribute
      (int_literal))
    (at_attribute
      (true))
    (at_attribute
      (int))
    (type
      (int))
    (declarator
      (identifier))))

================================================================================
Placement new
================================================================================

void f(void[] buf)
{
    auto a = new (buf) Node(1, 2);
    auto b = new (buf.ptr) int[4];
    auto c = new (buf) class Base {};
}

--------------------------------------------------------------------------------

(source_file
  (function_declaration
    (type
      (void))
    (identifier)
    (parameters
      (parameter
        (type
          (void))
        (identifier)))
    (function_body
      (block_statement
        (auto_declaration
          (storage_class
            (auto))
          variable: (identifier)
          value: (call_expression
            (new_expression
              (new)
              placement: (expression
                (identifier))
              (type
                (identifier)))
            (named_arguments
              (named_argument
                (expression
                  (int_literal)))
              (named_argument
                (expression
                  (int_literal))))))
        (auto_declaration
          (storage_class
            (auto))
          variable: (identifier)
          value: (new_expression
            (new)
            placement: (expression
              (property_expression
                (identifier)
                (identifier)))
            (type
              (int)
              (expression
                (int_literal)))))
        (auto_declaration
          (storage_class
            (auto))
          variable: (identifier)
          value: (new_expression
            (new)
            placement: (expression
              (identifier))
            (class)
            (base_class
              (identifier))
            (aggregate_body)))))))

================================================================================
Token string with a postfix
================================================================================

string a = q{int x;}c;
wstring b = q{int y;}w;

--------------------------------------------------------------------------------

(source_file
  (variable_declaration
    (type
      (string))
    (declarator
      (identifier)
      (string_literal
        (token_string
          (keyword
            (int))
          (identifier)))))
  (variable_declaration
    (type
      (wstring))
    (declarator
      (identifier)
      (string_literal
        (token_string
          (keyword
            (int))
          (identifier))))))

================================================================================
Interface template without a body
================================================================================

interface Visitor(T);

--------------------------------------------------------------------------------

(source_file
  (interface_declaration
    (interface)
    (identifier)
    (template_parameters
      (template_parameter
        (identifier)))))

================================================================================
Attributes before a version specification
================================================================================

version (X86) {}
else private version = Fast;
public debug = Trace;

--------------------------------------------------------------------------------

(source_file
  (conditional_declaration
    (condition
      (version_condition
        (version)
        (identifier)))
    (else)
    (version_specification
      (private)
      (version)
      (identifier)))
  (debug_specification
    (public)
    (debug)
    (identifier)))

================================================================================
Conditional colon with nothing after it
================================================================================

module platform.none;

version (None):

--------------------------------------------------------------------------------

(source_file
  (module_def
    (module_declaration
      (module)
      (module_fqn
        (identifier)
        (identifier)))
    (conditional_declaration
      (condition
        (version_condition
          (version)
          (identifier))))))

================================================================================
Ref after return in member function attributes
================================================================================

struct Buffer
{
    int[] data;
    inout(int)[] items() return ref scope inout nothrow @trusted { return data; }
}

--------------------------------------------------------------------------------

(source_file
  (struct_declaration
    (struct)
    (identifier)
    (aggregate_body
      (variable_declaration
        (type
          (int))
        (declarator
          (identifier)))
      (function_declaration
        (type
          (type_ctor
            (inout))
          (type
            (int)))
        (identifier)
        (parameters)
        (member_function_attribute
          (return)
          (ref))
        (member_function_attribute
          (scope))
        (member_function_attribute
          (inout))
        (member_function_attribute
          (nothrow))
        (member_function_attribute
          (at_attribute
            (identifier)))
        (function_body
          (block_statement
            (return_statement
              (return)
              (expression
                (identifier)))))))))

================================================================================
Runtime type names declared by alias
================================================================================

alias size_t = typeof(int.sizeof);
alias string = immutable(char)[];

--------------------------------------------------------------------------------

(source_file
  (alias_declaration
    (alias)
    (alias_initializer
      (identifier)
      (type
        (typeof_expression
          (typeof)
          (expression
            (primary_expression
              (int)
              (identifier)))))))
  (alias_declaration
    (alias)
    (alias_initializer
      (identifier)
      (type
        (type_ctor
          (immutable))
        (type
          (char))))))

================================================================================
Directive after blanks on the first line
================================================================================

  #line 5 "a.d"
int a;

--------------------------------------------------------------------------------

(source_file
  (directive)
  (variable_declaration
    (type
      (int))
    (declarator
      (identifier))))
