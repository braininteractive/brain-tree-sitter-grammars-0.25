<?php

declare(strict_types=1);

$factor = 3;
$numbers = [1, 2, 3, 4, 5];

// Arrow functions capture by value automatically.
$tripled = array_map(fn(int $n): int => $n * $factor, $numbers);
$evens = array_filter($numbers, fn($n) => $n % 2 === 0);
$nested = fn($x) => fn($y) => $x + $y + $factor;
$byRef = fn&(array &$arr) => $arr;
$static = static fn(): int => 42;

// Closures with use, by-value and by-reference.
$total = 0;
$accumulate = function (int $n) use (&$total, $factor): void {
    $total += $n * $factor;
};
array_walk($numbers, $accumulate);

$counter = static function () {
    static $count = 0;
    return ++$count;
};

$greeter = function (string $greeting = 'Hello', string ...$names) use ($factor): string {
    return $greeting . ' ' . implode(', ', $names) . str_repeat('!', $factor);
};

// Binding closures.
class Box
{
    private int $secret = 7;
}
$peek = function () {
    return $this->secret;
};
$bound = Closure::bind($peek, new Box(), Box::class);
$value = $bound();
$viaCall = $peek->call(new Box());

// Callables.
$callables = [
    'strtoupper',
    [new ArrayObject([]), 'count'],
    'DateTime::createFromFormat',
    Closure::fromCallable('trim'),
];

usort($numbers, fn($a, $b) => $b <=> $a);
$sum = array_reduce($numbers, fn(?int $carry, int $item) => ($carry ?? 0) + $item);

// Generators.
function countdown(int $from): Generator
{
    while ($from > 0) {
        $received = yield $from--;
        if ($received === 'stop') {
            return 'stopped';
        }
    }
    yield from [0];
    return 'done';
}

foreach (countdown(3) as $key => $n) {
    echo $key, ':', $n, PHP_EOL;
}

$gen = (function () {
    yield 'a' => 1;
    yield 'b' => 2;
})();

echo $total, $counter(), $greeter('Hi', 'a', 'b'), $value, $viaCall, $sum, $nested(1)(2), $static();
