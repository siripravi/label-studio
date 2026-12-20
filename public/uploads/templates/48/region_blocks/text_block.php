<table width="100%" cellpadding="0" cellspacing="0" border="0" style="font-family: '{{ font_family }}', sans-serif; color: {{ text_color }}; background-color: {{ background_color }};">
    <tr>
        <td align="{{ layer.text_align|default('left') }}" style="padding: 2px;">
            <?php if (!empty($layer['show_label']) && !empty($layer['label_text'])): ?>
                <!-- Optional Icon + Label -->
                <span style="font-size: {{ label_font_size }}pt; color: {{ layer.label_text_color|default('#555555') }}; font-weight: bold;">
                    <?php if (!empty($layer['icon'])): ?>
                        <i class="<?= $layer['icon'] ?>" style="margin-right: 3px;"></i>
                    <?php endif; ?>
                    <?= htmlspecialchars($layer['label_text']) ?>:
                </span>
            <?php endif; ?>
            <span>Hello</span>
            <!-- Main Content Value (Supports custom_value or structured data inputs) -->
            <span style="font-size: {{ font_size }}pt;">
                <?= htmlspecialchars($data['value'] ?? $custom_value ?? '') ?>
            </span>
        </td>
    </tr>
</table>