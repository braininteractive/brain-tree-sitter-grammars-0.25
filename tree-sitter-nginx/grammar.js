const terminator = ";",
	softTerminator = choice(terminator),
	unicodeLetter = /\p{L}/,
	unicodeDigit = /[0-9]/,
	// As ngx_conf_read_token reads a word: it ends at whitespace, ";" or "{" ("{" stays in
	// a "${...}" variable), "\" escapes the next character, and a quote opens a quoted
	// word only at its start.
	wordChar = choice(/[^\s;{$\\]/, /\\(.|\n)?/, /\$\{?/),
	wordStart = choice(/[^\s;{"'$\\]/, /\\(.|\n)?/, /\$\{?/),
	quotedWord = choice(/"([^"\\]|\\(.|\n))*"/, /'([^'\\]|\\(.|\n))*'/),
	word = choice(quotedWord, seq(wordStart, repeat(wordChar))),
	// Words with blanks between them: a quote in the middle of a word is a character of
	// it (`.(\;|'|\")$` is one word)
	words = seq(word, repeat(seq(repeat1(/\s/), word)));

module.exports = grammar({
	name: "nginx",
	extras: ($) => [/\s/, $.comment],
	externals: ($) => [$._newline, $._indent, $._dedent, $.lua_code],
	conflicts: ($) => [[$.file, $.mask]],
	rules: {
		source_file: ($) =>
			repeat(
				choice(
					$.directive,
					$.block,
					$.if,
					$.map,
					$.attribute,
					$.location,
					$.lua_block,
				),
			),
		comment: (_) => prec.left(token(seq("#", /.*/))),

		_body: ($) =>
			repeat1(
				choice(
					$.directive,
					$.block,
					$.if,
					$.map,
					$.attribute,
					$.location,
					$.lua_block,
				),
			),

		_attribute_value: ($) =>
			choice(
				$.quoted_string_literal,
				$.string_literal,
				$.auto,
				$.level,
				$.boolean,
				$.connection_method,
				$.size,
				$.time,
				$.numeric_literal,
				alias($._digit_word, $.value),
				alias($.random_value, $.value),
			),
		attribute: ($) =>
			seq(
				alias(
					choice(
						$._word,
						"''",
						$.string_literal,
						$.quoted_string_literal,
						$._entry_word,
						$._name_word,
					),
					$.keyword,
				),
				choice(
					$.block,
					terminator, // no parameters: `internal;`, `ip_hash;`
					seq(
						$._attribute_value,
						repeat(seq(/\s/, $._attribute_value)),
						// a blank may come before ";" too: `listen 80 ;`
						optional(/\s/),
						choice(terminator, $.block),
					),
				),
				optional($._newline),
			),

		condition: (_) =>
			token(seq("(", repeat(/\s/), optional(words), repeat(/\s/), ")")),
		if: ($) => seq("if", field("condition", $.condition), $.block),

		location_route: (_) => token(prec(-1, words)),
		location_modifier: (_) =>
			choice(
				"=", // An exact match of the URI path.
				"~", // A case-sensitive regular expression match.
				"~*", //A case-insensitive regular expression match.
				"^~", //Indicates that the following path should be considered the best non-regular expression match.
			),

		location: ($) =>
			seq("location", optional($.location_modifier), $.location_route, $.block),

		// OpenResty (lua-nginx-module): the block of a *_by_lua_block directive holds Lua
		// code, read up to its closing "}" past the braces of Lua strings and comments
		// (src/scanner.c). set_by_lua_block names its variable first.
		lua_block: ($) =>
			seq(
				alias($._lua_block_keyword, $.keyword),
				optional($.var),
				"{",
				optional($.lua_code),
				"}",
				optional($._newline),
			),
		// Defined before _word so that it wins a tie.
		_lua_block_keyword: (_) => token(/[a-z_]+_by_lua_block/),

		directive: ($) =>
			choice(
				$._boolean_directive,
				$._time_directive,
				$._number_directive,
				$._number_or_auto_directive,
				$._debug_points_directive,
				$._file_directive,
				$._include_directive,
				$._use_directive,
				$._working_directory_directive,
				$._working_core_directive,
				$._affinity_directive,
				$._abstract_directive,
				$._env_directive,
				$._error_log_directive,
				$._thread_pool_directive,
				$._user_directive,
				$._events_directive,
				$._return_directive,
			),

		block: ($) => seq("{", optional($._newline), optional($._body), "}"),
		on: (_) => "on",
		off: (_) => "off",
		boolean: ($) => choice($.on, $.off),
		auto: (_) => "auto",
		cpumask: (_) => token(/[01]+/),
		connection_method: (_) =>
			choice("select", "poll", "kqueue", "epoll", "/dev/poll", "eventport"), // https://nginx.org/en/docs/events.html
		level: (_) =>
			choice(
				"debug",
				"info",
				"notice",
				"warn",
				"error",
				"crit",
				"alert",
				"emerg",
			), //https://nginx.org/en/docs/ngx_core_module.html#error_log
		time: (_) => token(seq(repeat1(unicodeDigit), /(ms|s|m|h|d|w|M|y)/)), // https://nginx.org/en/docs/syntax.html
		size: (_) => token(seq(repeat1(unicodeDigit), /[mkgMKG]/)),
		_fileish: (_) => choice(unicodeDigit, unicodeLetter, "/", ".", "-", "_"),
		file: ($) => prec.left(seq($._fileish, repeat($._fileish))),
		mask: ($) =>
			prec.right(seq(choice($._fileish, "*"), repeat(choice($._fileish, "*")))),
		_word: (_) =>
			token(
				seq(
					unicodeLetter,
					repeat(choice(unicodeLetter, unicodeDigit, "-", "_")),
				),
			),
		var: (_) =>
			token(
				seq(
					choice(unicodeLetter, "$"),
					repeat(choice(unicodeLetter, unicodeDigit, "_", "$")),
				),
			),
		quoted_string_literal: (_) =>
			prec.right(token(seq("'", repeat(/[^']|(\\\')/), "'"))),
		string_literal: (_) => token(seq('"', repeat(/[^"]|(\\\")/), '"')),
		numeric_literal: (_) =>
			token(
				seq(
					repeat1(/[0-9]/),
					optional(seq(".", repeat1(/[0-9]/))),
					optional(
						seq(choice("e", "E"), optional(choice("+", "-")), repeat1(/[0-9]/)),
					),
				),
			),
		// A word that starts with a digit and is not a number, time or size, such as an
		// address: 127.0.0.1:8080, 10.0.0.0/8. Defined after those so that they win a tie.
		_digit_word: (_) => token(seq(/[0-9]/, repeat(wordChar))),
		// An entry of a map, geo or split_clients block starts with any word, not only with
		// a letter: 10.0.0.0/8, ::1, ~^/api, *.example.com, /old, 200, 0.5%
		_entry_word: (_) => token(seq(/[^\p{L}\s;{}#"']/, repeat(wordChar))),
		// A name that starts with a letter and goes on past letters, digits, "-" and "_":
		// the MIME types of a types block (text/html, image/svg+xml), map and geo entries
		// (example.com). Defined after _word so that _word wins a tie.
		_name_word: (_) => token(seq(/\p{L}/, repeat(wordChar))),

		map: ($) =>
			seq(
				"map",
				optional(
					choice(
						$.string_literal,
						$.quoted_string_literal,
						alias($._map_source_word, $.value),
					),
				),
				repeat1(choice($.var, $._word)),
				$.block,
			),
		// A map source that is neither one variable nor one plain word, such as
		// $scheme:$host. Defined after var and _word so that they win a tie.
		_map_source_word: (_) => token(seq(wordStart, repeat(wordChar))),
		// Any other word. It is never empty (`internal;` holds no value), and it is defined
		// after the other value tokens so that they win a tie (`on`, `auto`, `80`, `10m`,
		// `"a"`) while a longer word wins over them: `onetimesecret`, `autobrr.*` and
		// `alertmanager` are one value, not `on`, `auto` or `alert` and the rest.
		random_value: (_) => token(choice(quotedWord, repeat1(wordChar))),

		_boolean_directive: ($) =>
			seq(
				alias($._boolean_keyword, $.keyword),
				$.boolean,
				terminator,
				optional($._newline),
			),
		_boolean_keyword: (_) =>
			choice(
				"accept_mutex",
				"daemon",
				"master_process",
				"multi_accept",
				"pcre_jit",
			),

		_time_directive: ($) =>
			seq(
				alias($._time_keyword, $.keyword),
				$.time,
				terminator,
				optional($._newline),
			),
		_time_keyword: (_) =>
			choice(
				"accept_mutex_delay",
				"worker_shutdown_timeout",
				"timer_resolution",
			),

		_number_directive: ($) =>
			seq(
				alias($._number_keyword, $.keyword),
				choice(
					$.numeric_literal,
					alias($._negative_number, $.numeric_literal), // worker_priority -10;
				),
				terminator,
				optional($._newline),
			),
		_negative_number: (_) => token(seq("-", /[0-9]+/)),
		_number_keyword: (_) =>
			choice(
				"worker_aio_requests",
				"worker_connections",
				"worker_priority",
				"worker_rlimit_nofile",
			),

		_file_directive: ($) =>
			seq(
				alias($._file_keyword, $.keyword),
				choice($.file, $.string_literal, $.quoted_string_literal),
				terminator,
				optional($._newline),
			),
		_file_keyword: (_) => choice("load_module", "lock_file", "pid"),

		_include_directive: ($) =>
			seq(
				alias("include", $.keyword),
				// a path may be quoted: include "fastcgi.conf";
				choice($.file, $.mask, $.string_literal, $.quoted_string_literal),
				terminator,
				optional($._newline),
			),

		_number_or_auto_directive: ($) =>
			seq(
				alias("worker_processes", $.keyword),
				choice($.numeric_literal, $.auto),
				terminator,
				optional($._newline),
			),

		_debug_points_directive: ($) =>
			seq(
				alias("debug_points", $.keyword),
				alias(choice("abort", "stop"), $.constant),
				terminator,
				optional($._newline),
			),

		_use_directive: ($) =>
			seq(
				alias("use", $.keyword),
				alias($.connection_method, $.constant),
				terminator,
				optional($._newline),
			),

		_working_directory_directive: ($) =>
			seq(
				alias("working_directory", $.keyword),
				choice($.file, $.string_literal, $.quoted_string_literal),
				terminator,
				optional($._newline),
			),

		_working_core_directive: ($) =>
			seq(
				alias("worker_rlimit_core", $.keyword),
				$.size,
				terminator,
				optional($._newline),
			),

		_affinity_directive: ($) =>
			seq(
				alias("worker_cpu_affinity", $.keyword),
				seq(choice($.auto, $.cpumask), repeat(choice($.auto, $.cpumask))),
				terminator,
				optional($._newline),
			),

		_abstract_directive: ($) =>
			seq(
				alias(choice("debug_connection", "ssl_engine"), $.keyword),
				alias(/[^;]+/, $.value),
				terminator,
				optional($._newline),
			),

		// return code [text|URL]; or return URL; (ngx_http_rewrite_module)
		_return_directive: ($) =>
			seq(
				alias("return", $.keyword),
				choice(
					seq($.numeric_literal, optional(alias($.random_value, $.value))),
					alias($.random_value, $.value),
				),
				terminator,
				optional($._newline),
			),

		_env_directive: ($) =>
			seq(
				alias("env", $.keyword),
				alias(/[A-Z][A-Z0-9_]+/, $.variable),
				optional(seq("=", alias(/[^;]+/, $.value))),
				terminator,
				optional($._newline),
			),

		_error_log_directive: ($) =>
			seq(
				alias("error_log", $.keyword),
				choice(
					$.file,
					$.string_literal,
					$.quoted_string_literal,
					alias($._log_target, $.value),
				),
				optional(seq(/\s/, $.level)),
				optional(/\s/),
				terminator,
				optional($._newline),
			),

		// syslog:server=unix:/dev/log, memory:32m (ngx_core_module, error_log)
		_log_target: (_) => token(seq(choice("syslog:", "memory:"), repeat(wordChar))),

		_thread_poll_variable: ($) =>
			seq(
				alias(choice("threads", "max_queue"), $.keyword),
				"=",
				$.numeric_literal,
			),

		_thread_pool_directive: ($) =>
			seq(
				alias("thread_pool", $.keyword),
				alias($._word, $.value),
				alias($._thread_poll_variable, $.variable),
				optional(seq(/\s/, alias($._thread_poll_variable, $.variable))),
				optional(/\s/),
				terminator,
				optional($._newline),
			),

		_user_directive: ($) =>
			seq(
				alias("user", $.keyword),
				alias($._word, $.value),
				optional(alias($._word, $.value)),
				terminator,
				optional($._newline),
			),

		_events_directive: ($) =>
			seq(alias("events", $.keyword), $.block, optional($._newline)),
	},
});
