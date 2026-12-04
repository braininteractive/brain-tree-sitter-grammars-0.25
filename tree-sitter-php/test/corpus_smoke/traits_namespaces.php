<?php

declare(strict_types=1);

namespace App\Support;

use App\Contracts\{Arrayable, Jsonable as JsonContract};
use App\Models\{User, Post, Comment};
use function App\Helpers\{array_get, str_slug};
use const App\Config\{DEBUG, VERSION};
use Psr\Log\LoggerInterface;
use Countable, IteratorAggregate;

trait Timestamps
{
    protected ?\DateTimeImmutable $createdAt = null;

    public function touch(): void
    {
        $this->createdAt = new \DateTimeImmutable();
    }

    abstract public function getKey(): int|string;

    public static function bootTimestamps(): void {}
}

trait SoftDeletes
{
    protected bool $deleted = false;

    public function delete(): void
    {
        $this->deleted = true;
    }

    public function touch(): void {}
}

abstract class Model implements Arrayable, JsonContract, Countable
{
    use Timestamps, SoftDeletes {
        Timestamps::touch insteadof SoftDeletes;
        SoftDeletes::touch as protected softTouch;
        delete as public remove;
    }

    protected static array $booted = [];

    public function __construct(protected array $attributes = [])
    {
        static::$booted[static::class] = true;
    }

    public function __get(string $key): mixed
    {
        return $this->attributes[$key] ?? null;
    }

    public function __set(string $key, mixed $value): void
    {
        $this->attributes[$key] = $value;
    }

    public function count(): int
    {
        return \count($this->attributes);
    }

    abstract protected function table(): string;
}

final class Article extends Model implements IteratorAggregate
{
    public function getKey(): int|string
    {
        return $this->attributes['id'] ?? 0;
    }

    protected function table(): string
    {
        return 'articles';
    }

    public function getIterator(): \ArrayIterator
    {
        return new \ArrayIterator($this->attributes);
    }

    public function toArray(): array
    {
        return $this->attributes;
    }

    public function toJson(int $options = 0): string
    {
        return json_encode($this->toArray(), $options) ?: '{}';
    }
}

namespace App\Helpers;

function str_slug(string $s): string
{
    return strtolower(trim(preg_replace('/[^A-Za-z0-9-]+/', '-', $s), '-'));
}
