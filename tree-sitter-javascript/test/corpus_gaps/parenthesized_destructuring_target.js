// Not fixed: parenthesized simple targets inside destructuring assignment patterns.
[(x)] = [1];
({ a: (obj.b) } = {});
[...(a.b)] = [];
