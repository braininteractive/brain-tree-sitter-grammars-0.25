package literals

const (
	decimal      = 1_000_000
	octal        = 0o755
	octalLegacy  = 0644
	hex          = 0xDEAD_BEEF
	binary       = 0b1010_0101
	float        = 3.14159
	exponent     = 6.022e23
	leadingDot   = .5
	trailingDot  = 1.
	hexFloat     = 0x1p-2
	hexFloatFrac = 0x1.8p+3
	imaginary    = 2i
	imagFloat    = 1.5e3i
	imagHex      = 0x10i
	complexSum   = 1 + 2i
)

const (
	plain       = "hello, world"
	escapes     = "tab\tnewline\nquote\"backslash\\"
	unicode     = "\u00e9\U0001F600"
	octalEsc    = "\101\102"
	hexEsc      = "\x41\x42"
	raw         = `C:\no\escapes\n here`
	rawMulti    = `line one
line two "quoted"`
	runeA       = 'a'
	runeNewline = '\n'
	runeQuote   = '\''
	runeUnicode = '\u2603'
	runeBig     = '\U0001F600'
	runeHex     = '\x7f'
	runeOctal   = '\000'
	runeUTF8    = 'é'
)

var (
	bytesLit  = []byte("bytes")
	runesLit  = []rune("runes")
	arr       = [...]string{0: "zero", 2: "two"}
	sliceLit  = []float64{1, 2.5, 3e2}
	mapLit    = map[string][]int{"a": {1}, "b": {2, 3}}
	ptrLit    = &struct{ N int }{N: 1}
	funcLit   = func(x int) int { return x * x }
	nilSlice  []int
	zeroValue struct{}
)
