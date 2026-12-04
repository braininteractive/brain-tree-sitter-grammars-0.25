<?php

declare(strict_types=1);

namespace App\Types;

interface A {}
interface B {}
interface C {}

/**
 * PHP 8.2: readonly classes, DNF types, standalone null/false/true, constants in traits.
 */
readonly class Money
{
    public function __construct(
        public int $amount,
        public string $currency,
    ) {}

    public function add(Money $other): static
    {
        return new static($this->amount + $other->amount, $this->currency);
    }
}

final readonly class Point
{
    public function __construct(public float $x = 0.0, public float $y = 0.0) {}
}

trait HasPrefix
{
    public const PREFIX = 'id_';

    public function prefixed(string $s): string
    {
        return self::PREFIX . $s;
    }
}

class Resolver
{
    use HasPrefix;

    public function resolve((A&B)|C|null $input): (A&B)|null
    {
        if ($input instanceof A && $input instanceof B) {
            return $input;
        }
        return null;
    }

    public function both(A&B $x): A&B
    {
        return $x;
    }

    public function alwaysTrue(): true
    {
        return true;
    }

    public function nothing(): null
    {
        return null;
    }

    public function failure(): false
    {
        return false;
    }

    public function either(int|string|false $v): int|string
    {
        return $v === false ? 0 : $v;
    }
}

#[\SensitiveParameter]
function login(#[\SensitiveParameter] string $password): bool
{
    return password_verify($password, '$2y$10$hash');
}
