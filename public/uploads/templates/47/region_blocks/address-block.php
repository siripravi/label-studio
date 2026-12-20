<?php
/** @var array $layer */
$fontFamily = $layer['font_family'] ?? 'Arial';
$fontSizeVal = $layer['font_size'] ?? 9;
$textColor = $layer['text_color'] ?? '#000000';
$bgColor = $layer['background_color'] ?? 'transparent';

$data = is_array($layer['data'] ?? null) ? $layer['data'] : (json_decode($layer['data'] ?? '{}', true) ?: []);

// Street lines
$line1 = trim($data['line1'] ?? '');
$line2 = trim($data['line2'] ?? '');

// City, State, ZIP combination
$city = trim($data['city'] ?? '');
$state = trim($data['state'] ?? '');
$zip = trim($data['zip'] ?? '');

$cityState = implode(', ', array_filter([$city, $state]));
$cityStateZip = trim(implode(' ', array_filter([$cityState, $zip])));

// Construct strict 2-line layout
$addressLine1 = $line1;
if (!empty($line2)) {
    $addressLine1 .= ', ' . $line2;
}
$addressLine2 = $cityStateZip;
?>

<table width="100%" height="100%" cellpadding="0" cellspacing="0" style="background-color: <?= htmlspecialchars($bgColor) ?>; width: 100% !important; height: 100% !important; table-layout: fixed; box-sizing: border-box; margin: 0; padding: 0;">
    <tr>
        <td align="left" style="vertical-align: middle; width: 100%; height: 100%; padding: 0 4px; box-sizing: border-box;">
            <div style="font-family: <?= htmlspecialchars($fontFamily) ?>; font-size: <?= (int)$fontSizeVal ?>pt; color: <?= htmlspecialchars($textColor) ?>; line-height: 1.2; width: 100%; word-break: break-word; overflow: hidden;">
                <?php if (!empty($addressLine1)): ?>
                    <div style="width: 100%;"><?= htmlspecialchars($addressLine1) ?></div>
                <?php endif; ?>
                <?php if (!empty($addressLine2)): ?>
                    <div style="width: 100%;"><?= htmlspecialchars($addressLine2) ?></div>
                <?php endif; ?>
            </div>
        </td>
    </tr>
</table>