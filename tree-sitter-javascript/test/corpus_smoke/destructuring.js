// Destructuring with defaults, renaming, rest and nested patterns.

const user = {
  id: 7,
  profile: { name: 'Ada', langs: ['en', 'fr'] },
  settings: undefined,
};

const { id, profile: { name, langs: [primary, secondary = 'none'] } } = user;
const { settings: { theme = 'dark', ...otherSettings } = {}, ...restOfUser } = user;
const [head, , third = 3, ...tail] = [1, 2, undefined, 4, 5];
const { ['computed' + 'Key']: computed = null } = {};
const { 'quoted-key': quoted = 'q', 0: zero } = { 0: 'z' };

let a = 1, b = 2;
[a, b] = [b, a];
({ a, b = 10 } = { a: 3 });
[user.id, user.profile.name] = [8, 'Grace'];

function draw({ x = 0, y = 0, size: { w, h } = { w: 1, h: 1 } } = {}, ...shapes) {
  return [x, y, w, h, shapes.length];
}

const pick = ({ a, b }, [c, d] = []) => ({ a, b, c, d });

for (const [key, { value = 0 } = {}] of Object.entries({ k: { value: 1 } })) {
  console.log(key, value);
}

for (const { length } of ['abc', 'de']) {
  console.log(length);
}

try {
  throw { code: 'E1', detail: { reason: 'x' } };
} catch ({ code, detail: { reason } }) {
  console.log(code, reason);
}

const merged = { ...user, ...user.profile, extra: true };
const copy = [...head.toString(), ...tail];
const call = Math.max(...tail, ...[0, -1]);

export { id, name, primary, secondary, theme, otherSettings, restOfUser, third, computed, quoted, zero, draw, pick, merged, copy, call };
