<?php

declare(strict_types=1);

namespace App\Config;

use Override;

interface HasVersion
{
    const string VERSION = '1.0';
}

/**
 * PHP 8.3: typed class constants, dynamic class-constant fetch, #[\Override].
 */
class Settings implements HasVersion
{
    public const string NAME = 'settings';
    final protected const int LIMIT = 10;
    private const ?array DEFAULTS = ['debug' => false];
    public const float|int RATIO = 1.5;
    const bool ENABLED = true;

    public function __construct(private readonly array $values = []) {}

    public function get(string $key): mixed
    {
        // Dynamic class constant fetch.
        $constName = strtoupper($key);
        return static::{$constName} ?? self::{'DEFAULTS'}[$key] ?? null;
    }

    public function __clone(): void
    {
        // PHP 8.3 allows re-initialising readonly properties during cloning.
    }
}

class DevSettings extends Settings
{
    #[Override]
    public function get(string $key): mixed
    {
        return parent::get($key) ?? 'dev';
    }

    #[\Override]
    public function __clone(): void {}
}

enum Level: int
{
    case Low = 1;
    case High = 10;

    const DEFAULT = self::Low;
}

$name = 'High';
$level = Level::{$name};
$constant = Settings::{'NAME'};
$ok = json_validate('{"a": 1}');
$rand = (new \Random\Randomizer())->getFloat(0.0, 1.0);
echo $constant, $level->value, $ok ? 'valid' : 'invalid', $rand;
