<?php

declare(strict_types=1);

use App\Http\{Request, Response};

final class QueryBuilder
{
    private array $parts = [];

    public function select(string ...$cols): self
    {
        $this->parts[] = 'SELECT ' . implode(', ', $cols);
        return $this;
    }

    public function from(string $table): self
    {
        $this->parts[] = "FROM {$table}";
        return $this;
    }

    public function toSql(): string
    {
        return implode(' ', $this->parts);
    }

    public const string DRIVER = 'pgsql';

    public static function make(): static
    {
        return new static();
    }
}

// PHP 8.4: member access on `new` without wrapping parentheses.
$sql = new QueryBuilder()->select('id', 'name')->from('users')->toSql();
$driver = new QueryBuilder()::DRIVER;
$made = new QueryBuilder()::make();
$prop = new ArrayObject([1, 2])->count();
$nullsafe = new SplObjectStorage()?->count();
$arr = new ArrayIterator([3, 4])[0];
$anon = new class { public int $x = 1; }->x;

// Old style still works.
$old = (new QueryBuilder())->select('*')->toSql();

// Implicitly nullable parameter types are deprecated; explicit nullable is preferred.
function handle(?Request $request = null): Response
{
    return new Response(status: 200, body: $request?->path() ?? '/');
}

// Lazy objects (PHP 8.4 reflection API).
$reflector = new ReflectionClass(QueryBuilder::class);
$lazy = $reflector->newLazyGhost(function (QueryBuilder $qb): void {
    $qb->select('1');
});

// Multibyte trim functions (PHP 8.4).
$clean = mb_trim("  héllo  ") . mb_ltrim("x") . mb_rtrim("y");
echo $sql, $driver, $clean;
