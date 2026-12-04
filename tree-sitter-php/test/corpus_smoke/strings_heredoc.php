<?php

$name = 'World';
$user = new stdClass();
$user->name = 'Ada';
$user->address = new stdClass();
$user->address->city = 'London';
$items = ['first', 'second', 'key' => 'value'];
$matrix = [[1, 2], [3, 4]];
$fn = 'strtoupper';

// Single-quoted strings: only \' and \\ are escapes.
$single = 'It\'s a \\ backslash, no $interpolation here\n';

// Double-quoted strings with escapes.
$escapes = "tab\tnewline\nquote\"dollar\$ unicode\u{1F600} hex\x41 octal\101";

// Interpolation forms.
$simple = "Hello $name!";
$prop = "Name: $user->name";
$index = "First: $items[0], key: $items[key]";
$braced = "City: {$user->address->city}";
$bracedIndex = "Cell: {$matrix[1][0]} and {$items['key']}";
$dollarBrace = "Hello ${name}";
$dollarBraceExpr = "Item ${items['key']}";
$methodCall = "Upper: {$fn($name)}";
$staticProp = "Version: {$user->name}s";

// Heredoc with interpolation.
$html = <<<HTML
    <div class="user">
        <h1>{$user->name}</h1>
        <p>Lives in {$user->address->city}, says "$name".</p>
        <span>{$items['key']} \$escaped \t tab</span>
    </div>
    HTML;

// Heredoc with quoted identifier.
$sql = <<<"SQL"
SELECT * FROM users WHERE name = '$name'
SQL;

// Nowdoc: no interpolation.
$raw = <<<'EOT'
    Raw $name and {$user->name} are not interpolated.
    Backslashes \n stay literal.
    EOT;

// Heredoc as a function argument (flexible syntax, PHP 7.3+).
printf(<<<TXT
    %s has %d items
    TXT, $name, count($items));

// Execution operator (backticks) with interpolation.
$listing = `ls -la $name`;

// Concatenation and sprintf.
$joined = 'a' . "b" . <<<X
c
X . sprintf('%05.2f', 3.14159);

echo $single, $escapes, $simple, $prop, $index, $braced, $bracedIndex, $dollarBrace,
    $dollarBraceExpr, $methodCall, $staticProp, $html, $sql, $raw, $listing, $joined;
