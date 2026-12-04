<?php
// A parenthesised expression that starts with a class named like a cast word.
// The `(` could open a cast such as `(string) $x`, so the word is lexed as the cast
// keyword. Pre-existing: crates.io tree-sitter-php 0.24.2 fails the same way.
$value = (String::X);
