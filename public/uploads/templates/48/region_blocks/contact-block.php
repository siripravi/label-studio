<?php
/** @var array $layer */
$fontFamily = $layer['font_family'] ?? 'Arial';
$fontSize = ($layer['font_size'] ?? 9) . 'pt';
$textColor = $layer['text_color'] ?? '#000000';
$bgColor = $layer['background_color'] ?? 'transparent';

$data = is_array($layer['data'] ?? null) ? $layer['data'] : (json_decode($layer['data'] ?? '{}', true) ?: []);
$email = trim($data['email'] ?? '');
$phone = trim($data['phone'] ?? '');
$web = trim($data['web'] ?? '');
?>

<table width="100%" height="100%" cellpadding="0" cellspacing="0" style="background-color: <?= htmlspecialchars($bgColor) ?>; width: 100%; height: 100%; box-sizing: border-box;">
    <tr>
        <td align="center" style="vertical-align: middle; padding: 0 4px; font-family: <?= htmlspecialchars($fontFamily) ?>; font-size: <?= htmlspecialchars($fontSize) ?>; color: <?= htmlspecialchars($textColor) ?>; white-space: nowrap; overflow: hidden;">
            <?php $hasPrev = false; ?>

            <?php if (!empty($email)): ?>
                <span style="overflow: hidden; text-overflow: ellipsis; max-width: 35%; display: inline-block; vertical-align: middle;"><?= htmlspecialchars($email) ?></span>
                <?php $hasPrev = true; ?>
            <?php endif; ?>

            <?php if (!empty($phone)): ?>
                <?php if ($hasPrev): ?> &bull; <?php endif; ?>
                <span style="overflow: hidden; text-overflow: ellipsis; display: inline-block; vertical-align: middle;"><?= htmlspecialchars($phone) ?></span>
                <?php $hasPrev = true; ?>
            <?php endif; ?>

            <?php if (!empty($web)): ?>
                <?php if ($hasPrev): ?> &bull; <?php endif; ?>
                <span style="overflow: hidden; text-overflow: ellipsis; max-width: 35%; display: inline-block; vertical-align: middle;"><?= htmlspecialchars($web) ?></span>
            <?php endif; ?>
        </td>
    </tr>
</table>