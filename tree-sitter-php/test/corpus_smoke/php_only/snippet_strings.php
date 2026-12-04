$who = 'World';
$data = ['k' => 'v', 3 => 'three'];
$obj = new stdClass();
$obj->prop = 'p';

$a = 'single $who \' \\';
$b = "double $who {$obj->prop} ${who} $data[k] {$data[3]} \t\n\u{2603}";
$c = <<<EOT
    Heredoc for $who with {$data['k']} and $obj->prop
    EOT;
$d = <<<'EOT'
    Nowdoc $who stays literal
    EOT;
$e = `echo $who`;
echo $a . $b . $c . $d . $e;
