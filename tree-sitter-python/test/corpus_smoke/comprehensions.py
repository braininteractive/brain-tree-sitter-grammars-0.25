"""Comprehensions of all kinds and generator expressions."""
matrix = [[1, 2, 3], [4, 5, 6]]
words = ["alpha", "beta", "gamma"]

flat = [cell for row in matrix for cell in row]
evens = [n for n in range(20) if n % 2 == 0 if n > 4]
labels = ["even" if n % 2 == 0 else "odd" for n in range(5)]
lengths = {word: len(word) for word in words}
inverse = {v: k for k, v in lengths.items() if v > 4}
initials = {word[0] for word in words}
total = sum(x * x for x in range(10))
pairs = [(i, j) for i in range(3) for j in range(i)]
transposed = [[row[i] for row in matrix] for i in range(3)]
nested = {k: [v for v in range(k)] for k in range(3)}
gen = (line.strip() for line in open(__file__) if line)
any_long = any(len(w) > 4 for w in words)
unpacked = [*words, *(w.upper() for w in words)]
merged = {**lengths, **{"delta": 5}}
first, *middle, last = range(5)
(a, b), c = (1, 2), 3
print(flat, evens, labels, inverse, initials, total, pairs, transposed, nested)
print(next(gen, None), any_long, unpacked, merged, first, middle, last, a, b, c)
