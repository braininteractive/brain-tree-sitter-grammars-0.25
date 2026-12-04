<?php

/**
 * File-level docblock.
 *
 * @package   App\Util
 * @license   MIT
 */

declare(strict_types=1);

namespace App\Util;

// A line comment.
# A hash comment.
/* A block comment. */
/*
 * Multi-line block comment.
 */

/**
 * Collection of helpers.
 *
 * @template TKey of array-key
 * @template TValue
 * @implements \IteratorAggregate<TKey, TValue>
 */
final class Collection implements \IteratorAggregate
{
    /** @var array<TKey, TValue> */
    private array $items;

    /**
     * @param array<TKey, TValue> $items Initial items.
     */
    public function __construct(array $items = [])
    {
        $this->items = $items; // trailing line comment
    }

    /**
     * Map every item.
     *
     * @template TMapped
     * @param callable(TValue, TKey): TMapped $callback
     * @return static<TKey, TMapped>
     * @throws \RuntimeException When the callback fails.
     */
    public function map(callable $callback): static
    {
        $keys = array_keys($this->items);
        return new static(array_combine($keys, array_map($callback, $this->items, $keys)));
    }

    /** @return \ArrayIterator<TKey, TValue> */
    public function getIterator(): \ArrayIterator
    {
        return new \ArrayIterator($this->items); # hash trailing comment
    }

    #[\ReturnTypeWillChange]
    public function count()
    {
        return /* inline */ \count($this->items);
    }
}

$c = new Collection(['a' => 1]);
$m = $c->map(fn(int $v, string $k): string => "$k=$v");
// Comment ending with a close tag stays a comment in PHP only up to the tag. ?>
<p>after the comment</p>
<?php
echo 'end';
