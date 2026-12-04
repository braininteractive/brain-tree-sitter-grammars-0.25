// Tagless PHP, as embedded by template engines.
$items = $items ?? ['alpha', 'beta', 'gamma'];
$total = 0;

foreach ($items as $index => $item) {
    if ($index % 2 === 0) {
        continue;
    }
    $total += strlen($item);
}

$label = match (true) {
    $total === 0 => 'empty',
    $total < 10 => 'short',
    default => 'long',
};

$upper = array_map(strtoupper(...), $items);
$found = array_find($items, fn(string $s): bool => str_starts_with($s, 'b'));
$first = $items[0] ?? null;
$name = $user?->profile?->name ?? 'guest';

echo "Total: {$total}, label: $label, first: {$first}", PHP_EOL;
printf('%s has %d items%s', $name, count($items), PHP_EOL);

$i = 0;
while ($i < 3) {
    $i++;
}
for ($j = 10; $j > 0; $j -= 3) {
    echo $j;
}
