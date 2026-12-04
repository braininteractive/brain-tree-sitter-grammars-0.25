// Line comment
/* Block comment */
/*
 * Multi-line block comment with * asterisks *
 */
/** Doc-style comment
 *  @param x value
 */
// Line comment continued \
   onto the next line

#include <stdio.h>

static const char *messages[] = {
    "simple",
    "escapes: \a\b\f\n\r\t\v\\\'\"\?",
    "octal \0 \12 \123 hex \x1F",
    "unicode € \U0001F680",
    "multi" "part" /* comment between */ "string",
    "line\
continuation",
};

int main(void) {
    char c = '\\';
    char nul = '\0';
    puts(messages[0]); // trailing comment
    printf("%c%c\n", c, nul); /* trailing block */
    return 0;
}
