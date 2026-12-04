<?php

declare(strict_types=1);

namespace App;

use App\Contracts\{Renderer, Cache as CacheContract};

interface View
{
    public function render(array $vars = []): string;
}

abstract class BaseView implements View
{
    abstract protected function template(): string;

    public function render(array $vars = []): string
    {
        extract($vars, EXTR_SKIP);
        ob_start();
        try {
            include $this->template();
        } finally {
            $out = ob_get_clean();
        }
        return $out === false ? '' : $out;
    }
}

function view(string $name): View
{
    return new class($name) extends BaseView {
        public function __construct(private string $name) {}

        protected function template(): string
        {
            return __DIR__ . "/views/{$this->name}.php";
        }
    };
}
?>
