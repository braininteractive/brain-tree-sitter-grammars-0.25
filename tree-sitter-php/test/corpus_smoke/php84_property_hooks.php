<?php

declare(strict_types=1);

namespace App\Model;

/**
 * PHP 8.4 property hooks.
 */
final class User
{
    public string $fullName {
        get => $this->first . ' ' . $this->last;
    }

    public string $email {
        get {
            return strtolower($this->email);
        }
        set(string $value) {
            if (!filter_var($value, FILTER_VALIDATE_EMAIL)) {
                throw new \InvalidArgumentException("Invalid email: {$value}");
            }
            $this->email = $value;
        }
    }

    public int $age {
        set => max(0, $value);
    }

    public array $tags = [] {
        &get => $this->tags;
    }

    public function __construct(
        private string $first,
        private string $last,
        string $email,
    ) {
        $this->email = $email;
    }
}

interface HasArea
{
    public float $area { get; }
}

interface Named
{
    public string $name { get; set; }
}

abstract class Shape implements HasArea
{
    abstract public float $area { get; }
}

class Square extends Shape
{
    public function __construct(public float $side) {}

    public float $area {
        get => $this->side ** 2;
    }
}

class Temperature
{
    public function __construct(
        public float $celsius {
            set (float $value) {
                $this->celsius = round($value, 2);
            }
        },
    ) {}

    public float $fahrenheit {
        get => $this->celsius * 9 / 5 + 32;
        set => $this->celsius = ($value - 32) * 5 / 9;
    }

    public final string $label {
        final get => sprintf('%.1f°C', $this->celsius);
    }
}

$u = new User('Ada', 'Lovelace', 'ADA@example.com');
echo $u->fullName, PHP_EOL, $u->email;
