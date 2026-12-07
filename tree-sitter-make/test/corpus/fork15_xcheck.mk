================================================================================
Function arguments split as make splits them
================================================================================

A := $(subst a,b,c) $(info a, b) $(word 2,x,y)
B := $(call f,a,b) $(if $(X),,y) $(subst \,/,$(P))
C := ${patsubst %.c,%.o,a.c} $(subst (a,b),c,d)

--------------------------------------------------------------------------------

(makefile
  (variable_assignment
    name: (word)
    value: (text
      (function_call
        (arguments
          argument: (text)
          argument: (text)
          argument: (text)))
      (function_call
        (arguments
          argument: (text)))
      (function_call
        (arguments
          argument: (text)
          argument: (text)))))
  (variable_assignment
    name: (word)
    value: (text
      (function_call
        (arguments
          argument: (text)
          argument: (text)
          argument: (text)))
      (function_call
        (arguments
          argument: (text
            (variable_reference
              (word)))
          argument: (text)
          argument: (text)))
      (function_call
        (arguments
          argument: (text)
          argument: (text)
          argument: (text
            (variable_reference
              (word)))))))
  (variable_assignment
    name: (word)
    value: (text
      (function_call
        (arguments
          argument: (text)
          argument: (text)
          argument: (text)))
      (function_call
        (arguments
          argument: (text)
          argument: (text)
          argument: (text))))))

================================================================================
A function name with no blank after it names a variable
================================================================================

DIRS := $(foreach dir,$(SUBDIRS),$(dir)/x) $(info)

--------------------------------------------------------------------------------

(makefile
  (variable_assignment
    name: (word)
    value: (text
      (function_call
        (arguments
          argument: (text)
          argument: (text
            (variable_reference
              (word)))
          argument: (text
            (variable_reference
              (word)))))
      (variable_reference
        (word)))))

================================================================================
Automatic variables: $| is one, $/ is not
================================================================================

lib: a | b ; @echo $| $/ $(/etc/os) 'x$$|y'

--------------------------------------------------------------------------------

(makefile
  (rule
    (targets
      (word))
    normal: (prerequisites
      (word))
    order_only: (prerequisites
      (word))
    (recipe
      (recipe_line
        (shell_text
          (automatic_variable)
          (variable_reference
            (word))
          (variable_reference
            (word))
          (escape))))))

================================================================================
A dollar before a line continuation joins the lines
================================================================================

LONG := one$\
        two
all: d$\
     ep

--------------------------------------------------------------------------------

(makefile
  (variable_assignment
    name: (word)
    value: (text
      (variable_reference
        (word))))
  (rule
    (targets
      (word))
    normal: (prerequisites
      (concatenation
        (word)
        (variable_reference
          (word))
        (word)))))

================================================================================
Rules without targets, grouped double-colon rules
================================================================================

: a.o
&: ;
a b &:: c

--------------------------------------------------------------------------------

(makefile
  (rule
    (targets
      (word))
    normal: (prerequisites
      (word)))
  (rule
    (targets
      (word))
    (recipe))
  (rule
    (targets
      (word)
      (word))
    normal: (prerequisites
      (word))))

================================================================================
POSIX immediate assignment, computed undefine, modifiers in any order
================================================================================

A :::= $(B)
undefine $(1)_FLAGS
override export C = 1
private export D := 2
unexport E = 3
t: unexport F = 4

--------------------------------------------------------------------------------

(makefile
  (variable_assignment
    name: (word)
    value: (text
      (variable_reference
        (word))))
  (undefine_directive
    variable: (concatenation
      (variable_reference
        (word))
      (word)))
  (override_directive
    (export_directive
      (variable_assignment
        name: (word)
        value: (text))))
  (private_directive
    (export_directive
      (variable_assignment
        name: (word)
        value: (text))))
  (unexport_directive
    (variable_assignment
      name: (word)
      value: (text)))
  (variable_assignment
    target_or_pattern: (list
      (word))
    name: (word)
    value: (text)))

================================================================================
Load directive
================================================================================

load ext.so(init_ext)
-load a.so
load: ; @:

--------------------------------------------------------------------------------

(makefile
  (load_directive
    filenames: (list
      (archive
        archive: (word)
        members: (list
          (word)))))
  (load_directive
    filenames: (list
      (word)))
  (rule
    (targets
      (word))
    (recipe
      (recipe_line
        (shell_text)))))

================================================================================
Negated glob brackets in names
================================================================================

clean: a.[!o]* b.[^c]

--------------------------------------------------------------------------------

(makefile
  (rule
    (targets
      (word))
    normal: (prerequisites
      (word)
      (word))))

================================================================================
Names starting with an automatic-variable character
================================================================================

.SECONDEXPANSION:
lib/%.a: $$(%-objs) $$(@:.a=.o)
	cp $(@D) $(*F) $(%_list) $(@x)

--------------------------------------------------------------------------------

(makefile
  (rule
    (targets
      (word)))
  (rule
    (targets
      (word))
    normal: (prerequisites
      (variable_reference
        (word))
      (substitution_reference
        pattern: (word)
        replacement: (word)))
    (recipe
      (recipe_line
        (shell_text
          (automatic_variable)
          (automatic_variable)
          (variable_reference
            (word))
          (variable_reference
            (word)))))))

================================================================================
Recipe lines holding only a prefix
================================================================================

check:
ifeq "$(NATIVE)" "false"
	$(error no native compiler)
else
	@
endif
	-

--------------------------------------------------------------------------------

(makefile
  (rule
    (targets
      (word))
    (recipe
      (conditional
        condition: (ifeq_directive
          arg0: (string
            string: (variable_reference
              (word)))
          arg1: (string))
        consequence: (recipe_line
          (shell_text
            (function_call
              (arguments
                argument: (text)))))
        (else_directive
          consequence: (recipe_line
            (shell_text))))
      (recipe_line
        (shell_text)))))

================================================================================
Names starting with an exclamation mark
================================================================================

OBJS-$(!CONFIG_VULKAN) += stub.o
A != echo a

--------------------------------------------------------------------------------

(makefile
  (variable_assignment
    name: (concatenation
      (word)
      (variable_reference
        (word)))
    value: (text))
  (shell_assignment
    name: (word)
    value: (shell_command)))

================================================================================
Backslashes before a closing parenthesis and inside names
================================================================================

DELIM := $(strip \)
include $(TOPDIR)\Make.defs

--------------------------------------------------------------------------------

(makefile
  (variable_assignment
    name: (word)
    value: (text
      (function_call
        (arguments
          argument: (text)))))
  (include_directive
    filenames: (list
      (concatenation
        (variable_reference
          (word))
        (word)))))

================================================================================
Punctuation alone as a conditional argument
================================================================================

ifeq ($(MKRELOC),:)
X := 1
endif

--------------------------------------------------------------------------------

(makefile
  (conditional
    condition: (ifeq_directive
      arg0: (variable_reference
        (word))
      arg1: (word))
    consequence: (variable_assignment
      name: (word)
      value: (text))))

================================================================================
VPATH starting with a colon
================================================================================

VPATH = :sim
VPATH += :$(SRC)

--------------------------------------------------------------------------------

(makefile
  (VPATH_assignment
    value: (paths
      (word)))
  (VPATH_assignment
    value: (paths
      (variable_reference
        (word)))))
