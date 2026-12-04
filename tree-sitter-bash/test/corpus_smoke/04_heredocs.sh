#!/usr/bin/env bash
name="world"
cat <<EOF
Hello, $name!
Today is $(date +%A).
Escaped \$name stays literal.
EOF

	cat <<-INDENTED
	Leading tabs are stripped
		including nested ones
	INDENTED

cat <<'RAW'
No $expansion here, nor $(commands) or `backticks`.
RAW

cat <<"QUOTED"
Double-quoted delimiter also disables $expansion.
QUOTED

paste <(cat <<A
one
A
) - <<B
two
B

cat <<FIRST
first heredoc body
FIRST
cat <<SECOND | sed 's/^/> /'
second heredoc body, piped
SECOND

python3 - "$name" <<'PY' | tr a-z A-Z
import sys
print("hi", sys.argv[1])
PY

grep -c x <<< "here string with x"
read -r first rest <<< "$name and more"
tr ' ' '\n' <<<"$first $rest"
cat > report.txt << END_OF_TEXT
written to a file by ${USER:-someone}
END_OF_TEXT

if true; then
	cat <<-NESTED
	inside an if block
	NESTED
fi

sql=$(cat <<SQL
SELECT * FROM users WHERE name = '$name';
SQL
)
echo "$sql"
