<?php

declare(strict_types=1);

namespace App\Domain;

/**
 * PHP 8.4 asymmetric visibility, lazy-ish patterns and #[\Deprecated].
 */
class Account
{
    public private(set) int $balance = 0;
    public protected(set) ?string $owner = null;
    private(set) string $currency = 'EUR';
    protected private(set) array $history = [];
    public readonly string $id;

    public function __construct(
        public private(set) string $number,
        protected(set) string $branch = 'main',
        public readonly int $createdAt = 0,
    ) {
        $this->id = bin2hex(random_bytes(8));
    }

    public function deposit(int $amount): static
    {
        $this->balance += $amount;
        $this->history[] = ['deposit', $amount];
        return $this;
    }

    #[\Deprecated(message: 'use deposit() instead', since: '2.0')]
    public function add(int $amount): void
    {
        $this->deposit($amount);
    }
}

#[\Deprecated]
function legacy_helper(): void {}

#[\Deprecated('replaced by Account::deposit', since: '8.4')]
const OLD_LIMIT = 100;

$account = new Account('FR76-0000');
$account->deposit(50)->deposit(25);
echo $account->balance;

// New array functions in 8.4.
$first = array_find([1, 2, 3], fn(int $n): bool => $n > 1);
$any = array_any(['a', 'b'], static fn(string $s) => $s === 'b');
$all = array_all([2, 4], fn($n) => $n % 2 === 0);
$key = array_find_key(['x' => 1, 'y' => 2], fn($v) => $v === 2);
