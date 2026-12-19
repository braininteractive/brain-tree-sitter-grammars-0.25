<?php $items = ['a', 'b']; $show = true; ?>
<?php if ($show): ?>
  <ul>
  <?php foreach ($items as $i => $item): ?>
    <li class="<?= $i ?>"><?= $item ?></li>
  <?php endforeach; ?>
  </ul>
<?php elseif ($items): ?>
  <p>some</p>
<?php else: ?>
  <p>none</p>
<?php endif; ?>
<?php for ($i = 0; $i < 2; $i++): ?>
  <hr>
<?php endfor; ?>
<?php $n = 0; while ($n < 2): $n++; ?>
  <span>tick</span>
<?php endwhile; ?>
<?php switch ($n): ?>
<?php case 1: ?>
  <i>one</i>
<?php break; ?>
<?php default: ?>
  <i>other</i>
<?php endswitch; ?>
