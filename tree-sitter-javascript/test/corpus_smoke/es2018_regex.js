// Regular expression literals, ES2018 through ES2025.

const date = /(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})/u;
const lookbehind = /(?<=\$)\d+(\.\d+)?/g;
const negativeLookbehind = /(?<!\\)"/g;
const dotAll = /start.*end/s;
const unicodeProperty = /\p{Script=Greek}+/u;
const sticky = /foo/y;
const hasIndices = /(?<word>\w+)/d;

// ES2024: the `v` flag with set notation and string properties
const setOps = /[\p{L}--[a-z]]/v;
const intersection = /[\p{ASCII}&&\p{Letter}]/v;
const emoji = /^\p{RGI_Emoji}$/v;
const nestedClass = /[[a-z]--[aeiou]]+/v;

// ES2025: duplicate named capture groups in different alternatives
const dupGroups = /(?<year>\d{4})-\d{2}|\d{2}-(?<year>\d{4})/;

// ES2025: pattern modifiers
const modifiers = /(?i:hello) World/;
const removeModifier = /(?-i:Case)sensitive/i;
const mixedModifiers = /(?m-s:^a.b$)/s;

const slashInClass = /[/]+/;
const escapedSlash = /a\/b/g;
const allFlags = /x/dgimsuy;

const m = date.exec('2025-06-15');
console.log(m?.groups?.year, '2025-06-15'.replace(date, '$<day>/$<month>/$<year>'));
console.log('a1b2'.replaceAll(/\d/g, (d) => d * 2));
console.log(RegExp.escape?.('a.b*c'));

for (const match of 'a1 b2 c3'.matchAll(/(?<letter>[a-z])(?<digit>\d)/g)) {
  const { letter, digit } = match.groups;
  console.log(letter, digit, match.indices);
}

const divided = 10 / 2 / 5;
const notRegex = divided /2/ 1;

export {
  lookbehind, negativeLookbehind, dotAll, unicodeProperty, sticky, hasIndices,
  setOps, intersection, emoji, nestedClass, dupGroups, modifiers, removeModifier,
  mixedModifiers, slashInClass, escapedSlash, allFlags, notRegex,
};
