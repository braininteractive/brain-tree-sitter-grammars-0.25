// C23 preprocessor: #embed, #elifdef, #elifndef, #warning, __has_include, __has_c_attribute
#include <stdio.h>
#include "local_header.h"

#if __has_include(<threads.h>)
#  include <threads.h>
#  define HAVE_THREADS 1
#elifdef USE_PTHREADS
#  include <pthread.h>
#elifndef NO_THREADS
#  warning "no thread support detected"
#else
#  error "threads are required"
#endif

#ifdef DEBUG
#  define LOG(fmt, ...) fprintf(stderr, fmt __VA_OPT__(,) __VA_ARGS__)
#elifdef TRACE
#  define LOG(fmt, ...) ((void)0)
#endif

#if __has_c_attribute(nodiscard)
#  define NODISCARD [[nodiscard]]
#else
#  define NODISCARD
#endif

#pragma once
#pragma GCC diagnostic push
#line 100 "generated.c"

static const unsigned char icon[] = {
#embed "icon.png"
};

static const unsigned char limited[] = {
#embed "data.bin" limit(16) prefix(0x00,) suffix(,0xFF) if_empty(0)
};

#define STR(x) #x
#define CAT(a, b) a##b
#undef CAT
