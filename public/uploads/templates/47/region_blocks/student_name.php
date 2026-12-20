<?php
/**
 * Region Block: Student Name
 * Receives: $layer, $theme, $resolvedFontSize
 */

// 1. Define region-specific defaults or icons
$iconClass = $layer['icon'] ?? 'bi-person-badge'; // Bootstrap icon or similar
$labelText = $layer['label_text'] ?? 'Name';
$valueText = $layer['custom_value'] ?? 'Student Full Name';

// 2. Fetch styles from active theme & layer settings
$layoutFormat = $layer['layout_format'] ?? 'horizontal'; // horizontal or vertical
$showLabel = (string)($layer['show_label'] ?? '1') === '1';
$textColor = $layer['text_color'] ?? $theme['text_color'] ?? '#000000';
$labelColor = $layer['label_text_color'] ?? $theme['label_text_color'] ?? '#555555';
$fontSize = $resolvedFontSize ?? 9;
$labelFontSize = $layer['label_font_size'] ?? 8;

// 3. Build HTML Output for TCPDF
$html = '<div style="display: flex; ' . ($layoutFormat === 'vertical' ? 'flex-direction: column;' : 'flex-direction: row; align-items: center; gap: 4px;') . '">';

if ($showLabel && !empty($labelText)) {
    $html .= '<span style="font-size: ' . $labelFontSize . 'pt; color: ' . $labelColor . '; font-weight: bold;">';
    // Optional icon rendering
    if (!empty($iconClass)) {
        $html .= '<i class="' . $iconClass . '" style="margin-right: 3px;"></i>';
    }
    $html .= htmlspecialchars($labelText) . ':';
    $html .= '</span>';
}

$html .= '<span style="font-size: ' . $fontSize . 'pt; color: ' . $textColor . ';">';
$html .= htmlspecialchars($valueText);
$html .= '</span>';

$html .= '</div>';

return $html;