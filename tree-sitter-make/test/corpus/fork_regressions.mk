================================================================================
Computed variable names
================================================================================

obj-$(CONFIG_FOO) += foo.o
lib-$(CONFIG_BAR)-y := bar.o
$(1)_SRCS = a.c

--------------------------------------------------------------------------------

(makefile
  (variable_assignment
    (concatenation
      (word)
      (variable_reference
        (word)))
    (text))
  (variable_assignment
    (concatenation
      (word)
      (variable_reference
        (word))
      (word))
    (text))
  (variable_assignment
    (concatenation
      (variable_reference
        (word))
      (word))
    (text)))

================================================================================
Target-specific export, override and private assignments
================================================================================

test: export GOFLAGS = -mod=mod
debug: override CFLAGS += -g
check: private CHECKED := 1
debug_%:: mode := debug

--------------------------------------------------------------------------------

(makefile
  (variable_assignment
    (list
      (word))
    (word)
    (text))
  (variable_assignment
    (list
      (word))
    (word)
    (text))
  (variable_assignment
    (list
      (word))
    (word)
    (text))
  (variable_assignment
    (list
      (word))
    (word)
    (text)))

================================================================================
Last line without a trailing newline
================================================================================

all: build
--------------------------------------------------------------------------------

(makefile
  (rule
    (targets
      (word))
    (prerequisites
      (word))))

================================================================================
Substitution references with an empty pattern or replacement
================================================================================

OBJS = $(SRCS:=.o) $(NAMES:.in=) $(@:.o=.d) $(<:.y=.c)

--------------------------------------------------------------------------------

(makefile
  (variable_assignment
    (word)
    (text
      (substitution_reference
        (word)
        (word)
        (word))
      (substitution_reference
        (word)
        (word)
        (word))
      (substitution_reference
        (word)
        (word))
      (substitution_reference
        (word)
        (word)))))

================================================================================
Function names used as variable names
================================================================================

DIRS := $(foreach dir,$(SUBDIRS),$(dir)/%)
FILES := $(foreach file,$(ALL),$(file).o)

--------------------------------------------------------------------------------

(makefile
  (variable_assignment
    (word)
    (text
      (function_call
        (arguments
          (text)
          (text
            (variable_reference
              (word)))
          (text
            (variable_reference
              (word)))))))
  (variable_assignment
    (word)
    (text
      (function_call
        (arguments
          (text)
          (text
            (variable_reference
              (word)))
          (text
            (variable_reference
              (word))))))))

================================================================================
Empty variable, empty argument, colon in a variable name
================================================================================

space := $() $()
PATHS = $(subst $() $(),:,$(DIRS))
$(info )
NUMBER ?= $(NUMBER:)

--------------------------------------------------------------------------------

(makefile
  (variable_assignment
    (word)
    (text
      (variable_reference
        (word))
      (variable_reference
        (word))))
  (variable_assignment
    (word)
    (text
      (function_call
        (arguments
          (text
            (variable_reference
              (word))
            (variable_reference
              (word)))
          (text)
          (text
            (variable_reference
              (word)))))))
  (function_call
    (arguments
      (text)))
  (variable_assignment
    (word)
    (text
      (variable_reference
        (word)))))

================================================================================
Brace-delimited function calls
================================================================================

TOOL = ${subst tool.,,${@}}
LIST = ${shell ls src}

--------------------------------------------------------------------------------

(makefile
  (variable_assignment
    (word)
    (text
      (function_call
        (arguments
          (text)
          (text)
          (text
            (automatic_variable))))))
  (variable_assignment
    (word)
    (text
      (shell_function
        (shell_command)))))

================================================================================
Empty arguments after the first
================================================================================

FLAGS = $(if $(DEBUG),-g,)

--------------------------------------------------------------------------------

(makefile
  (variable_assignment
    (word)
    (text
      (function_call
        (arguments
          (text
            (variable_reference
              (word)))
          (text)
          (text))))))

================================================================================
Shell command substitution after an escaped dollar
================================================================================

PKGS = $(shell \
	for f in $$(ls src | grep -v test); do echo $$f; done)
SUM = $(shell echo $$(( $(A) + $(B) )))
START = $$($(READELF) -h vmlinux | grep Entry)
DEFERRED = $$($(1)_SRCS:.c=.o)

--------------------------------------------------------------------------------

(makefile
  (variable_assignment
    (word)
    (text
      (shell_function
        (shell_command
          (variable_reference
            (concatenation
              (word)
              (word))
            (word)
            (word)
            (word))
          (escape)))))
  (variable_assignment
    (word)
    (text
      (shell_function
        (shell_command
          (escape)
          (variable_reference
            (word))
          (variable_reference
            (word))))))
  (variable_assignment
    (word)
    (text
      (variable_reference
        (concatenation
          (variable_reference
            (word))
          (word)
          (word))
        (word)
        (word))))
  (variable_assignment
    (word)
    (text
      (substitution_reference
        (concatenation
          (variable_reference
            (word))
          (word))
        (word)
        (word)))))

================================================================================
Static pattern rule with order-only prerequisites
================================================================================

$(OBJS): build/%.o: src/%.c | build
	$(CC) -c $< -o $@

--------------------------------------------------------------------------------

(makefile
  (rule
    (targets
      (variable_reference
        (word)))
    (pattern_list
      (word))
    (pattern_list
      (word))
    (prerequisites
      (word))
    (recipe
      (recipe_line
        (shell_text
          (variable_reference
            (word))
          (automatic_variable)
          (automatic_variable))))))

================================================================================
Empty order-only prerequisite list
================================================================================

setup: fetch configure | ## prepare the tree

--------------------------------------------------------------------------------

(makefile
  (rule
    (targets
      (word))
    (prerequisites
      (word)
      (word))
    (comment)))

================================================================================
Prerequisite list ending with a line continuation
================================================================================

all: one two \

%.o: %.c

--------------------------------------------------------------------------------

(makefile
  (rule
    (targets
      (word))
    (prerequisites
      (word)
      (word)))
  (rule
    (targets
      (word))
    (prerequisites
      (word))))

================================================================================
Trailing blanks after directives
================================================================================

ifneq ($(V),)
FLAGS += -v
else
FLAGS += -q
endif
$(info done) # note

--------------------------------------------------------------------------------

(makefile
  (conditional
    (ifneq_directive
      (variable_reference
        (word)))
    (variable_assignment
      (word)
      (text))
    (else_directive
      (variable_assignment
        (word)
        (text))))
  (function_call
    (arguments
      (text)))
  (comment))

================================================================================
Comment continued by a backslash
================================================================================

# first line \
  continued line
X = 1

--------------------------------------------------------------------------------

(makefile
  (comment)
  (variable_assignment
    (word)
    (text)))

================================================================================
Words with brackets, tilde, escaped space and non-ASCII
================================================================================

$(obj)/gen: $(src)/gen/*.[ch] ~/bin/tool
App\ Name.app: Info.plist
résumé.pdf: résumé.tex

--------------------------------------------------------------------------------

(makefile
  (rule
    (targets
      (concatenation
        (variable_reference
          (word))
        (word)))
    (prerequisites
      (concatenation
        (variable_reference
          (word))
        (word))
      (word)))
  (rule
    (targets
      (word))
    (prerequisites
      (word)))
  (rule
    (targets
      (word))
    (prerequisites
      (word))))

================================================================================
Line continuation before the assignment operator
================================================================================

flags-$(CONFIG_X) \
	:= -DX

--------------------------------------------------------------------------------

(makefile
  (variable_assignment
    (concatenation
      (word)
      (variable_reference
        (word)))
    (text)))

================================================================================
Empty VPATH and a dollar at the end of a line
================================================================================

VPATH :=
PATTERN := ^[0-9]+$

--------------------------------------------------------------------------------

(makefile
  (VPATH_assignment
    (paths
      (word)))
  (variable_assignment
    (word)
    (text)))

================================================================================
Archive members of a computed archive
================================================================================

$(LIB)(%.o): %.o

--------------------------------------------------------------------------------

(makefile
  (rule
    (targets
      (archive
        (variable_reference
          (word))
        (list
          (word))))
    (prerequisites
      (word))))

================================================================================
Undefined variable named by a shell command
================================================================================

FILES = $(go list ./... | grep -v vendor)

--------------------------------------------------------------------------------

(makefile
  (variable_assignment
    (word)
    (text
      (variable_reference
        (concatenation
          (word)
          (word)
          (word))
        (word)
        (word)
        (word)))))

================================================================================
Directive names used as targets
================================================================================

include: a.h b.h
export: data.json

--------------------------------------------------------------------------------

(makefile
  (rule
    (targets
      (word))
    (prerequisites
      (word)
      (word)))
  (rule
    (targets
      (word))
    (prerequisites
      (word))))

================================================================================
Conditional arguments with punctuation
================================================================================

ifeq ($(ARCH):$(STATIC),arm:y)
X = 1
endif
ifeq ($(shell $(PERL) -V:threads), threads='define';)
Y = 1
endif

--------------------------------------------------------------------------------

(makefile
  (conditional
    (ifeq_directive
      (concatenation
        (variable_reference
          (word))
        (variable_reference
          (word)))
      (concatenation
        (word)
        (word)))
    (variable_assignment
      (word)
      (text)))
  (conditional
    (ifeq_directive
      (shell_function
        (shell_command
          (variable_reference
            (word))))
      (concatenation
        (word)
        (string)))
    (variable_assignment
      (word)
      (text))))

================================================================================
Replacement with commas and equals signs
================================================================================

LDFLAGS += $(FLAGS:%=-Wl,%) $(TESTS:%=TEST=%)

--------------------------------------------------------------------------------

(makefile
  (variable_assignment
    (word)
    (text
      (substitution_reference
        (word)
        (word)
        (concatenation
          (word)
          (word)))
      (substitution_reference
        (word)
        (word)
        (concatenation
          (word)
          (word))))))

================================================================================
Nested define with a computed name
================================================================================

define inner-package
ifndef $(2)_BUILD_CMDS
define $(2)_BUILD_CMDS
	$$(MAKE) -C $$(@D)
endef
endif
endef

--------------------------------------------------------------------------------

(makefile
  (define_directive
    (word)
    (raw_text)))

================================================================================
A line holding only a variable reference
================================================================================

$(recurse)
$(eval $(call gen,foo))

--------------------------------------------------------------------------------

(makefile
  (variable_reference
    (word))
  (function_call
    (arguments
      (text
        (function_call
          (arguments
            (text)
            (text)))))))
