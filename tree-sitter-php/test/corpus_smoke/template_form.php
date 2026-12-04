<!-- A page that starts with HTML before any PHP tag. -->
<form method="post" action="/save">
<?php
$errors = $errors ?? [];
$fields = ['name' => 'Name', 'email' => 'E-mail'];
function old(string $key, string $default = ''): string
{
    return htmlspecialchars($_POST[$key] ?? $default, ENT_QUOTES, 'UTF-8');
}
foreach ($fields as $field => $label) { ?>
    <label for="<?= $field ?>"><?= $label ?></label>
    <input id="<?= $field ?>" name="<?= $field ?>" value="<?= old($field) ?>">
    <?php if (isset($errors[$field])) { ?>
        <span class="error"><?= $errors[$field] ?></span>
    <?php } ?>
<?php } ?>
    <select name="role">
        <?php foreach (['admin', 'user'] as $role) : ?>
            <option value="<?= $role ?>"<?= $role === ($_POST['role'] ?? '') ? ' selected' : '' ?>><?= ucfirst($role) ?></option>
        <?php endforeach ?>
    </select>
    <input type="hidden" name="csrf" value="<?= bin2hex(random_bytes(16)) ?>">
    <button type="submit">Save</button>
</form>
<?php
// The file ends inside PHP without a closing tag.
$footer = sprintf('&copy; %d', (int) date('Y'));
echo "<footer>{$footer}</footer>";
