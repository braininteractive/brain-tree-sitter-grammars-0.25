<?php

declare(strict_types=1);

namespace App\Http;

use Attribute;
use JsonSerializable;

#[Attribute(Attribute::TARGET_METHOD | Attribute::IS_REPEATABLE)]
final class Route
{
    public function __construct(
        public string $path,
        public array $methods = ['GET'],
        public ?string $name = null,
    ) {}
}

/**
 * PHP 8.0: constructor promotion, union types, match, named arguments,
 * nullsafe operator, attributes, static return type, mixed, throw expression.
 */
class Response implements JsonSerializable
{
    public function __construct(
        protected int|string $status = 200,
        protected mixed $body = null,
        private array $headers = [],
    ) {}

    public static function json(mixed $data, int $status = 200): static
    {
        return new static(status: $status, body: json_encode($data, flags: JSON_THROW_ON_ERROR));
    }

    public function jsonSerialize(): mixed
    {
        return ['status' => $this->status, 'body' => $this->body];
    }
}

class Controller
{
    #[Route('/users/{id}', methods: ['GET', 'HEAD'], name: 'user.show')]
    #[Route(path: '/u/{id}')]
    public function show(?Request $request, int $id): Response
    {
        $country = $request?->user()?->address?->country ?? 'unknown';
        $lang = $request?->header('Accept-Language') ?: 'en';

        $message = match (true) {
            $id <= 0 => throw new \InvalidArgumentException('bad id'),
            $id < 100 => 'small',
            $id < 1000, $id === 9999 => 'medium',
            default => 'large',
        };

        $code = match ($country) {
            'FR', 'BE' => 33,
            'US' => 1,
            default => null,
        };

        $value = $request->input('x') ?? throw new \LogicException('missing');

        return Response::json(data: compact('message', 'code', 'lang', 'value'), status: 200);
    }
}

$pos = str_contains('haystack', 'st') && str_starts_with('abc', 'a') && str_ends_with('abc', 'c');
$cls = $pos::class;
$s = htmlspecialchars('<a>', double_encode: false);
$arr = array_fill(start_index: 0, count: 3, value: 'x');
