# Kbuild-style object lists with computed variable names
obj-$(CONFIG_DEMO) += demo.o
demo-y := core.o util.o
demo-$(CONFIG_DEMO_DEBUG) += debug.o
ccflags-$(CONFIG_DEMO_DEBUG) += -DDEBUG

# Target-specific variables with modifiers
test: export GOFLAGS = -mod=mod
debug: override CFLAGS += -g -O0

# Conditionals whose arguments carry punctuation, trailing comments and blanks
ifeq ($(ARCH):$(STATIC),arm:y)
LDFLAGS += -static
else ifneq ($(filter %clean,$(MAKECMDGOALS)),) # cleaning
NO_DEPS := 1
endif # ARCH

# Substitution references, empty parts, brace functions
OBJS := $(SRCS:.c=.o) $(MODS:=.erl) $(NAMES:.in=)
WLFLAGS := $(LDFLAGS:%=-Wl,%)
TOOL = ${subst tool.,,${@}}
space := $() $()
PATTERN := ^[0-9]+\.[0-9]+$

# Shell command substitutions behind an escaped dollar
FILES := $(shell for f in $$(ls src | grep -v test); do echo $$f; done)

# A generator macro with nested defines and computed names
define demo-package
ifndef $(2)_BUILD_CMDS
define $(2)_BUILD_CMDS
	$$(MAKE) -C $$(@D) $$($(2)_MAKE_OPTS)
endef
endif
$(2)_DEPENDENCIES += host-tools
endef

$(eval $(call demo-package,demo,DEMO))

$(OBJS): build/%.o: src/%.c | build
	@mkdir -p $(@D)
	$(CC) $(CFLAGS) -c $< -o $@

.PHONY: all clean
all: $(OBJS)
clean:
	-rm -rf build
