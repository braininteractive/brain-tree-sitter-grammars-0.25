// Java 15: text blocks (JEP 378) with the `\s` and `\<line-terminator>`
// escapes; plus every other kind of string and character literal.
class Literals {
    static final String HTML = """
        <html>
            <body class="main">
                <p>Hello, "world"</p>
            </body>
        </html>
        """;

    static final String TRAILING = """
        red  \s
        green\s
        blue \s
        """;

    static final String JOINED = """
        This is one long line that is \
        split for readability in source \
        but has no newlines at runtime.""";

    static final String QUOTES = """
        Three quotes need an escape: \""" and a lone " is fine.
        Tabs\tand\nnewlines and unicode é and octal \101.
        """;

    static final String SQL = """
            SELECT id, name
              FROM users
             WHERE active = true
            """.stripIndent();

    String plain = "plain";
    String escapes = "tab\t newline\n cr\r quote\" backslash\\ formfeed\f backspace\b space\s";
    String unicode = "Aß😀";
    String octal = "\0 \7 \77 \377";
    char a = 'a';
    char quote = '\'';
    char nl = '\n';
    char uni = '☃';
    char space = '\s';
    int hex = 0xFF_FF;
    int bin = 0b1010_1010;
    int oct = 0_17;
    long big = 1_000_000_000_000L;
    float f = 1.5e-3f;
    double d = 0x1.8p1;
    double d2 = .5;
    boolean t = true;
    Object n = null;
}
