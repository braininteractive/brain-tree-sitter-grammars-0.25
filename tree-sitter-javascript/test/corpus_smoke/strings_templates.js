// Strings of every kind: escapes, template literals, tagged templates.

const single = 'it\'s a "quoted" string';
const double = "line one\nline two\ttabbed \\ backslash";
const unicode = '\u00e9\u{1F600}\x41\0';
const continued = 'first \
second';
const empty = '';
const emptyDouble = "";

const name = 'world';
const greeting = `Hello, ${name}!`;
const multiline = `
  <ul>
    ${['a', 'b'].map((item) => `<li>${item.toUpperCase()}</li>`).join('\n')}
  </ul>
`;
const nested = `outer ${`inner ${`deepest ${1 + 1}`}`} end`;
const withObject = `value: ${JSON.stringify({ a: { b: [1, 2] } })}`;
const escapedTemplate = `literal \${not} interpolated \` backtick`;
const conditional = `${name ? `hi ${name}` : 'anonymous'}`;

function html(strings, ...values) {
  return strings.raw.reduce((acc, str, i) => acc + str + (values[i] ?? ''), '');
}

const tagged = html`<p class="${'greeting'}">${greeting}</p>`;
const raw = String.raw`C:\Users\${name}\Documents`;
const memberTag = String.raw`\n is not a newline`;
const sql = db.sql`SELECT * FROM users WHERE id = ${42}`;
const chained = tag`a`.length;

const json = JSON.stringify({ single, double, unicode, continued }, null, 2);
const concat = 'a' + "b" + `c`;

export { empty, emptyDouble, multiline, nested, withObject, escapedTemplate, conditional, tagged, raw, memberTag, sql, chained, json, concat };
