<table width="100%" cellpadding="0" cellspacing="0" border="0" style="font-family: '{{ font_family }}', sans-serif; font-size: 6pt; color: {{ text_color }}; background-color: {{ background_color }}; text-align: center;">
    <tr>
        <td align="center" style="padding: 2px;">
            <?php 
            $line1 = $data['line1'] ?? '';
            $city = $data['city'] ?? '';
            $state = $data['state'] ?? '';
            $zip = $data['zip'] ?? '';
            
            echo htmlspecialchars(trim("$line1, $city, $state $zip", ', '));
            ?>
        </td>
    </tr>
</table>