<?php
/** @var array<int, array{title: string, done: bool}> $todos */
$todos = $todos ?? [['title' => 'Write tests', 'done' => true], ['title' => 'Ship', 'done' => false]];
$title = 'My <Todos>';
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <title><?= htmlspecialchars($title, ENT_QUOTES) ?></title>
    <style>
        .done { text-decoration: line-through; }
    </style>
</head>
<body>
    <h1><?= $title ?></h1>
    <?php if (count($todos) === 0): ?>
        <p class="empty">Nothing to do.</p>
    <?php elseif (count($todos) > 10): ?>
        <p>Too many!</p>
    <?php else: ?>
        <ul>
            <?php foreach ($todos as $i => $todo): ?>
                <li class="<?= $todo['done'] ? 'done' : '' ?>" data-index="<?= $i ?>">
                    <?= htmlspecialchars($todo['title']) ?>
                </li>
            <?php endforeach; ?>
        </ul>
    <?php endif; ?>

    <?php for ($n = 0; $n < 3; $n++): ?>
        <span><?php echo $n; ?></span>
    <?php endfor ?>

    <?php while (false): ?>
        <em>never</em>
    <?php endwhile; ?>

    <?php switch ($title):
        case 'x': ?>
            <b>x</b>
            <?php break;
        default: ?>
            <i>default</i>
    <?php endswitch; ?>

    <script>
        const todos = <?= json_encode($todos, JSON_HEX_TAG) ?>;
        console.log(todos.length);
    </script>
</body>
</html>
