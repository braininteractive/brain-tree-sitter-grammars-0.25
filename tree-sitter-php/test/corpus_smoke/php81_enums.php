<?php

declare(strict_types=1);

namespace App\Enums;

interface HasLabel
{
    public function label(): string;
}

/**
 * PHP 8.1: enums (pure and backed), readonly properties, never, first-class callables,
 * new in initializers, pure intersection types.
 */
enum Suit: string implements HasLabel
{
    case Hearts = 'H';
    case Diamonds = 'D';
    case Clubs = 'C';
    case Spades = 'S';

    const Wild = self::Spades;

    public function color(): string
    {
        return match ($this) {
            self::Hearts, self::Diamonds => 'Red',
            self::Clubs, self::Spades => 'Black',
        };
    }

    public function label(): string
    {
        return ucfirst(strtolower($this->name));
    }

    public static function fromChar(string $c): self
    {
        return self::from($c);
    }
}

enum Status
{
    case Active;
    case Inactive;
}

final class Logger
{
    public function __construct(
        public readonly string $channel = 'app',
        private readonly \DateTimeInterface $clock = new \DateTimeImmutable(),
    ) {}

    public function fail(string $msg): never
    {
        throw new \RuntimeException($msg);
    }

    public function iterate(\Iterator&\Countable $items): int
    {
        return count($items);
    }
}

$suit = Suit::tryFrom('H') ?? Suit::Spades;
$cases = Suit::cases();
$labels = array_map(fn(Suit $s) => $s->label(), $cases);

// First-class callable syntax.
$strlen = strlen(...);
$method = $suit->color(...);
$static = Suit::fromChar(...);
$logger = new Logger();
$fail = $logger->fail(...);

$arr = [...['a' => 1], ...['b' => 2]];
$octal = 0o755;
$isList = array_is_list([1, 2, 3]);

echo $strlen('four'), $method(), $static('D')->label(), $arr['b'], $octal, Status::Active->name;
