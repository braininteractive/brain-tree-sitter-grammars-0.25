// harness.c — parse one file with one grammar, linked against the tree-sitter
// C runtime. Built once per parser by tools/bar/bar_check.py with
// -DLANG_FN=tree_sitter_<name>, optionally under AddressSanitizer + UBSan.
//
//   harness stats   FILE      one JSON line: sizes, node/error counts, tree hash
//   harness nodes   FILE      TSV of named nodes: kind, start, end, inside-ERROR
//   harness threads FILE N    parse in N threads (twice each, reusing the parser)
//                             and on the main thread; report whether all trees agree
//   harness errors  FILE      outermost ERROR / MISSING nodes: kind, start, end, row, column
//                             [, row, column, type of the first token the ERROR skipped]
//   harness census MS         read file paths from stdin; parse each (cancelled after MS ms)
//                             and print aggregate counts: node kinds, forms (parent kind,
//                             cursor field, child kind) and where ERROR nodes stand.
//                             Names are printed as hex bytes (the caller escapes them).
//                             `X <n>` marks the n-th input line (from 0) as a file with an ERROR.
//   harness batch MS          read file paths from stdin; for each, print one JSON
//                             line (flushed) with the stats of a parse cancelled
//                             after MS milliseconds. Line `i` is the i-th path.
//
// Two hashes are reported: `hash` covers grammar symbol ids (same grammar build),
// `khash` covers kind names, field names and byte ranges, so trees from two
// different builds or versions of a grammar can be compared.
//
// The tree is walked with a TSTreeCursor (iterative), so very deep trees do
// not overflow the harness's own stack.

#include <pthread.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <tree_sitter/api.h>

#ifndef LANG_FN
#error "define LANG_FN, e.g. -DLANG_FN=tree_sitter_json"
#endif

extern const TSLanguage *LANG_FN(void);

static char *read_file(const char *path, size_t *len) {
  FILE *f = fopen(path, "rb");
  if (!f) { perror(path); exit(2); }
  fseek(f, 0, SEEK_END);
  long n = ftell(f);
  fseek(f, 0, SEEK_SET);
  char *buf = malloc(n > 0 ? (size_t)n : 1);
  if (n > 0 && fread(buf, 1, (size_t)n, f) != (size_t)n) { perror("read"); exit(2); }
  fclose(f);
  *len = (size_t)n;
  return buf;
}

static double now_ms(void) {
  struct timespec ts;
  clock_gettime(CLOCK_MONOTONIC, &ts);
  return ts.tv_sec * 1e3 + ts.tv_nsec / 1e6;
}

typedef struct {
  uint64_t hash, khash;
  size_t nodes, named, errors, missing, max_depth;
} Stats;

static inline uint64_t mix_str(uint64_t h, const char *str) {
  for (; str && *str; str++) { h ^= (unsigned char)*str; h *= 1099511628211ULL; }
  h ^= 0xff; h *= 1099511628211ULL;  // terminator, so "ab"+"c" != "a"+"bc"
  return h;
}

static inline uint64_t mix(uint64_t h, uint64_t v) {
  // FNV-1a over the 8 bytes of v.
  for (int i = 0; i < 8; i++) { h ^= (v >> (i * 8)) & 0xff; h *= 1099511628211ULL; }
  return h;
}

// Walk the whole tree. If `out` is non-NULL, also print every named node.
static Stats walk(TSTree *tree, FILE *out) {
  Stats s = {14695981039346656037ULL, 14695981039346656037ULL, 0, 0, 0, 0, 0};
  TSTreeCursor c = ts_tree_cursor_new(ts_tree_root_node(tree));
  size_t depth = 0, cap = 1024;
  unsigned char *in_err = calloc(cap, 1);  // in_err[d]: an ancestor at depth <= d is ERROR
  for (;;) {
    TSNode n = ts_tree_cursor_current_node(&c);
    bool err = ts_node_is_error(n);
    if (depth >= cap) { in_err = realloc(in_err, cap * 2); memset(in_err + cap, 0, cap); cap *= 2; }
    in_err[depth] = (depth > 0 && in_err[depth - 1]) || err;
    s.nodes++;
    if (ts_node_is_named(n)) s.named++;
    if (err) s.errors++;
    if (ts_node_is_missing(n)) s.missing++;
    if (depth > s.max_depth) s.max_depth = depth;
    s.hash = mix(s.hash, ((uint64_t)ts_node_symbol(n) << 32) | (uint64_t)depth);
    s.hash = mix(s.hash, ((uint64_t)ts_node_start_byte(n) << 32) | ts_node_end_byte(n));
    s.hash = mix(s.hash, ts_node_is_missing(n));
    s.khash = mix_str(s.khash, ts_node_type(n));
    s.khash = mix_str(s.khash, ts_tree_cursor_current_field_name(&c));
    s.khash = mix(s.khash, ((uint64_t)ts_node_start_byte(n) << 32) | ts_node_end_byte(n));
    s.khash = mix(s.khash, ((uint64_t)depth << 1) | (ts_node_is_named(n) ? 1 : 0));
    if (out && ts_node_is_named(n))
      fprintf(out, "%s\t%u\t%u\t%d\n", ts_node_type(n), ts_node_start_byte(n),
              ts_node_end_byte(n), (depth > 0 && in_err[depth - 1]) ? 1 : 0);
    if (ts_tree_cursor_goto_first_child(&c)) { depth++; continue; }
    while (!ts_tree_cursor_goto_next_sibling(&c)) {
      if (!ts_tree_cursor_goto_parent(&c)) goto done;
      depth--;
    }
  }
done:
  ts_tree_cursor_delete(&c);
  free(in_err);
  return s;
}

static TSParser *new_parser(void) {
  TSParser *p = ts_parser_new();
  if (!ts_parser_set_language(p, LANG_FN())) {
    fprintf(stderr, "language rejected by runtime (ABI %u)\n", ts_language_abi_version(LANG_FN()));
    exit(3);
  }
  return p;
}

static TSTree *parse(TSParser *p, const char *buf, size_t len) {
  TSTree *t = ts_parser_parse_string(p, NULL, buf, (uint32_t)len);
  if (!t) { fprintf(stderr, "parser returned no tree\n"); exit(4); }
  return t;
}

typedef struct { const char *buf; size_t len; uint64_t h1, h2; } Job;

typedef struct { const char *buf; size_t len; } Src;

// The first token an ERROR node skipped: a leaf child of the ERROR (or of an ERROR
// nested in it). Other children are complete subtrees that parsed fine.
static bool first_skipped(TSNode err, TSNode *out) {
  uint32_t n = ts_node_child_count(err);
  for (uint32_t i = 0; i < n; i++) {
    TSNode c = ts_node_child(err, i);
    if (ts_node_is_extra(c)) continue;
    if (ts_node_child_count(c) == 0) { *out = c; return true; }
    if (ts_node_is_error(c) && first_skipped(c, out)) return true;
  }
  return false;
}

static void print_errors(TSNode n) {
  if (ts_node_is_error(n) || ts_node_is_missing(n)) {
    TSPoint pt = ts_node_start_point(n);
    printf("%s%s\t%u\t%u\t%u\t%u", ts_node_is_missing(n) ? "MISSING " : "", ts_node_type(n),
           ts_node_start_byte(n), ts_node_end_byte(n), pt.row + 1, pt.column + 1);
    TSNode leaf;
    if (ts_node_is_error(n) && first_skipped(n, &leaf)) {
      TSPoint lp = ts_node_start_point(leaf);
      printf("\t%u\t%u\t%s", lp.row + 1, lp.column + 1, ts_node_type(leaf));
    }
    printf("\n");
    return;
  }
  if (!ts_node_has_error(n)) return;
  TSTreeCursor c = ts_tree_cursor_new(n);
  if (ts_tree_cursor_goto_first_child(&c)) {
    do { print_errors(ts_tree_cursor_current_node(&c)); } while (ts_tree_cursor_goto_next_sibling(&c));
  }
  ts_tree_cursor_delete(&c);
}

static const char *read_src(void *payload, uint32_t byte, TSPoint pt, uint32_t *bytes_read) {
  (void)pt;
  Src *s = payload;
  if (byte >= s->len) { *bytes_read = 0; return ""; }
  *bytes_read = (uint32_t)(s->len - byte);
  return s->buf + byte;
}

static double g_deadline;
static bool past_deadline(TSParseState *st) { (void)st; return now_ms() > g_deadline; }

static int batch(double budget_ms) {
  TSParser *p = new_parser();
  char path[8192];
  for (size_t i = 0; fgets(path, sizeof path, stdin); i++) {
    path[strcspn(path, "\n")] = 0;
    FILE *f = fopen(path, "rb");
    if (!f) { printf("{\"i\":%zu,\"status\":\"unreadable\"}\n", i); fflush(stdout); continue; }
    fclose(f);
    size_t len;
    char *buf = read_file(path, &len);
    Src src = {buf, len};
    TSInput input = {&src, read_src, TSInputEncodingUTF8, NULL};
    TSParseOptions opts = {NULL, past_deadline};
    double t0 = now_ms();
    g_deadline = t0 + budget_ms;
    TSTree *t = ts_parser_parse_with_options(p, NULL, input, opts);
    double ms = now_ms() - t0;
    if (!t) {
      ts_parser_reset(p);
      printf("{\"i\":%zu,\"status\":\"timeout\",\"bytes\":%zu,\"ms\":%.1f}\n", i, len, ms);
    } else {
      Stats s = walk(t, NULL);
      printf("{\"i\":%zu,\"status\":\"ok\",\"bytes\":%zu,\"ms\":%.1f,\"has_error\":%s,\"nodes\":%zu,"
             "\"named\":%zu,\"errors\":%zu,\"missing\":%zu,\"max_depth\":%zu,\"hash\":\"%016llx\","
             "\"khash\":\"%016llx\"}\n",
             i, len, ms, ts_node_has_error(ts_tree_root_node(t)) ? "true" : "false", s.nodes, s.named,
             s.errors, s.missing, s.max_depth, (unsigned long long)s.hash, (unsigned long long)s.khash);
      ts_tree_delete(t);
    }
    fflush(stdout);
    free(buf);
  }
  ts_parser_delete(p);
  return 0;
}

static void *thread_main(void *arg) {
  Job *j = arg;
  TSParser *p = new_parser();
  TSTree *t = parse(p, j->buf, j->len);
  j->h1 = walk(t, NULL).hash;
  ts_tree_delete(t);
  // Reuse the same parser: the external scanner must start from a clean state.
  t = parse(p, j->buf, j->len);
  j->h2 = walk(t, NULL).hash;
  ts_tree_delete(t);
  ts_parser_delete(p);
  return NULL;
}


// ---------------------------------------------------------------- census
// Counts and input line numbers only: no text and no path ever leaves this mode.

typedef struct { uint64_t key, nodes, files; uint32_t last; uint8_t used; } Slot;
typedef struct { Slot *s; size_t cap, n; } Map;

static void map_init(Map *m) { m->cap = 1u << 12; m->n = 0; m->s = calloc(m->cap, sizeof(Slot)); }

static Slot *map_slot(Map *m, uint64_t key) {
  if ((m->n + 1) * 2 > m->cap) {
    Map g = {calloc(m->cap * 2, sizeof(Slot)), m->cap * 2, 0};
    for (size_t i = 0; i < m->cap; i++)
      if (m->s[i].used) { Slot *d = map_slot(&g, m->s[i].key); *d = m->s[i]; }
    free(m->s);
    *m = g;
  }
  size_t i = (size_t)((key * 0x9E3779B97F4A7C15ULL) >> 20) & (m->cap - 1);
  while (m->s[i].used && m->s[i].key != key) i = (i + 1) & (m->cap - 1);
  if (!m->s[i].used) { m->s[i].used = 1; m->s[i].key = key; m->s[i].last = UINT32_MAX; m->n++; }
  return &m->s[i];
}

static void map_bump(Map *m, uint64_t key, uint32_t file) {
  Slot *s = map_slot(m, key);
  s->nodes++;
  if (s->last != file) { s->files++; s->last = file; }
}

#define NO_PARENT 0xFFFFu
static uint16_t canon[65536];

// Several symbol ids can share one kind name (aliases, repeated tokens):
// count them under the first id with the same name and the same visibility.
static void init_canon(const TSLanguage *L) {
  uint32_t n = ts_language_symbol_count(L);
  for (uint32_t i = 0; i < 65536; i++) canon[i] = (uint16_t)i;
  for (uint32_t i = 0; i < n && i < 65535; i++) {
    const char *ni = ts_language_symbol_name(L, (TSSymbol)i);
    if (!ni) continue;
    TSSymbolType ti = ts_language_symbol_type(L, (TSSymbol)i);
    for (uint32_t j = 0; j < i; j++) {
      const char *nj = ts_language_symbol_name(L, (TSSymbol)j);
      if (canon[j] == j && nj && ts_language_symbol_type(L, (TSSymbol)j) == ti && !strcmp(ni, nj)) {
        canon[i] = (uint16_t)j;
        break;
      }
    }
  }
}

static void print_hex(const char *str) {
  if (!str) { fputs("-", stdout); return; }
  if (!*str) { fputs("=", stdout); return; }  // empty name
  for (const unsigned char *c = (const unsigned char *)str; *c; c++) printf("%02x", *c);
}

static int census(double budget_ms) {
  const TSLanguage *L = LANG_FN();
  init_canon(L);
  TSParser *p = new_parser();
  Map kinds, forms, errs;
  map_init(&kinds); map_init(&forms); map_init(&errs);
  uint64_t files = 0, with_error = 0, with_missing = 0, timeouts = 0;
  size_t cap = 1024;
  uint16_t *parents = malloc(cap * sizeof(uint16_t));
  char path[8192];
  for (uint32_t fid = 0; fgets(path, sizeof path, stdin); fid++) {
    path[strcspn(path, "\n")] = 0;
    FILE *f = fopen(path, "rb");
    if (!f) continue;
    fclose(f);
    size_t len;
    char *buf = read_file(path, &len);
    Src src = {buf, len};
    TSInput input = {&src, read_src, TSInputEncodingUTF8, NULL};
    TSParseOptions opts = {NULL, past_deadline};
    g_deadline = now_ms() + budget_ms;
    TSTree *t = ts_parser_parse_with_options(p, NULL, input, opts);
    if (!t) { ts_parser_reset(p); timeouts++; free(buf); continue; }
    files++;
    int has_err = 0, has_miss = 0;
    TSTreeCursor c = ts_tree_cursor_new(ts_tree_root_node(t));
    size_t depth = 0;
    for (;;) {
      TSNode n = ts_tree_cursor_current_node(&c);
      int missing = ts_node_is_missing(n);
      uint16_t sym = canon[ts_node_symbol(n)];
      uint64_t named = ts_node_is_named(n) ? 1 : 0;
      uint16_t field = ts_tree_cursor_current_field_id(&c);
      uint16_t parent = depth ? parents[depth - 1] : NO_PARENT;
      if (missing) {
        has_miss = 1;  // zero-width placeholders are not code: not counted as kinds or forms
      } else {
        map_bump(&kinds, (uint64_t)sym | named << 16, fid);
        if (depth) map_bump(&forms, (uint64_t)parent | (uint64_t)field << 16 | (uint64_t)sym << 32 | named << 48, fid);
        if (ts_node_is_error(n)) { has_err = 1; map_bump(&errs, (uint64_t)parent | (uint64_t)field << 16, fid); }
      }
      if (depth >= cap) { cap *= 2; parents = realloc(parents, cap * sizeof(uint16_t)); }
      parents[depth] = sym;
      if (!missing && ts_tree_cursor_goto_first_child(&c)) { depth++; continue; }
      while (!ts_tree_cursor_goto_next_sibling(&c)) {
        if (!ts_tree_cursor_goto_parent(&c)) goto done;
        depth--;
      }
    }
  done:
    ts_tree_cursor_delete(&c);
    with_error += has_err;
    with_missing += has_miss;
    if (has_err) printf("X\t%u\n", fid);  // the input line of a file with an ERROR: its index, never its path
    ts_tree_delete(t);
    free(buf);
  }
  for (size_t i = 0; i < kinds.cap; i++) {
    Slot *s = &kinds.s[i];
    if (!s->used) continue;
    fputs("K\t", stdout); print_hex(ts_language_symbol_name(L, (TSSymbol)(s->key & 0xFFFF)));
    printf("\t%llu\t%llu\t%llu\n", (unsigned long long)(s->key >> 16 & 1), (unsigned long long)s->nodes,
           (unsigned long long)s->files);
  }
  for (size_t i = 0; i < forms.cap; i++) {
    Slot *s = &forms.s[i];
    if (!s->used) continue;
    uint16_t par = s->key & 0xFFFF, fld = s->key >> 16 & 0xFFFF, chd = s->key >> 32 & 0xFFFF;
    fputs("F\t", stdout); print_hex(ts_language_symbol_name(L, par));
    fputs("\t", stdout); print_hex(fld ? ts_language_field_name_for_id(L, fld) : NULL);
    fputs("\t", stdout); print_hex(ts_language_symbol_name(L, chd));
    printf("\t%llu\t%llu\t%llu\n", (unsigned long long)(s->key >> 48 & 1), (unsigned long long)s->nodes,
           (unsigned long long)s->files);
  }
  for (size_t i = 0; i < errs.cap; i++) {
    Slot *s = &errs.s[i];
    if (!s->used) continue;
    uint16_t par = s->key & 0xFFFF, fld = s->key >> 16 & 0xFFFF;
    fputs("E\t", stdout); print_hex(par == NO_PARENT ? NULL : ts_language_symbol_name(L, par));
    fputs("\t", stdout); print_hex(fld ? ts_language_field_name_for_id(L, fld) : NULL);
    printf("\t%llu\t%llu\n", (unsigned long long)s->nodes, (unsigned long long)s->files);
  }
  printf("S\t%llu\t%llu\t%llu\t%llu\n", (unsigned long long)files, (unsigned long long)with_error,
         (unsigned long long)with_missing, (unsigned long long)timeouts);
  ts_parser_delete(p);
  return 0;
}

int main(int argc, char **argv) {
  if (argc < 3) { fprintf(stderr, "usage: %s stats|nodes|threads FILE [N]\n", argv[0]); return 2; }
  const char *mode = argv[1];
  if (!strcmp(mode, "batch")) return batch(atof(argv[2]));
  if (!strcmp(mode, "census")) return census(atof(argv[2]));
  size_t len;
  char *buf = read_file(argv[2], &len);

  if (!strcmp(mode, "threads")) {
    int n = argc > 3 ? atoi(argv[3]) : 4;
    TSParser *p = new_parser();
    TSTree *t = parse(p, buf, len);
    uint64_t h0 = walk(t, NULL).hash;
    ts_tree_delete(t);
    ts_parser_delete(p);
    Job *jobs = calloc((size_t)n, sizeof(Job));
    pthread_t *th = calloc((size_t)n, sizeof(pthread_t));
    for (int i = 0; i < n; i++) { jobs[i] = (Job){buf, len, 0, 0}; pthread_create(&th[i], NULL, thread_main, &jobs[i]); }
    int agree = 1;
    for (int i = 0; i < n; i++) {
      pthread_join(th[i], NULL);
      if (jobs[i].h1 != h0 || jobs[i].h2 != h0) agree = 0;
    }
    printf("{\"threads\":%d,\"agree\":%s,\"hash\":\"%016llx\"}\n", n, agree ? "true" : "false",
           (unsigned long long)h0);
    return agree ? 0 : 5;
  }

  TSParser *p = new_parser();
  double t0 = now_ms();
  TSTree *t = parse(p, buf, len);
  double ms = now_ms() - t0;

  if (!strcmp(mode, "nodes")) {
    walk(t, stdout);
  } else if (!strcmp(mode, "errors")) {
    print_errors(ts_tree_root_node(t));
  } else {
    Stats s = walk(t, NULL);
    TSNode root = ts_tree_root_node(t);
    printf("{\"bytes\":%zu,\"ms\":%.1f,\"root\":\"%s\",\"has_error\":%s,\"nodes\":%zu,\"named\":%zu,"
           "\"errors\":%zu,\"missing\":%zu,\"max_depth\":%zu,\"hash\":\"%016llx\",\"khash\":\"%016llx\"}\n",
           len, ms, ts_node_type(root), ts_node_has_error(root) ? "true" : "false", s.nodes, s.named,
           s.errors, s.missing, s.max_depth, (unsigned long long)s.hash, (unsigned long long)s.khash);
  }
  ts_tree_delete(t);
  ts_parser_delete(p);
  free(buf);
  return 0;
}
