<table width="100%" cellpadding="0" cellspacing="0" border="0" style="font-family: '{{ font_family }}', sans-serif; font-size: 9pt; color: {{ text_color }}; background-color: {{ background_color }};">
    <tr>
        <td align="center" style="padding: 2px;">
            <!-- Center-aligned inner table wrapping all items -->
            <table border="0" cellpadding="0" cellspacing="0" align="center">
                <tr>
                    <!-- Email -->
                    {{ if email_icon }}
                    <td valign="middle" style="padding-right: 2px;" nowrap="nowrap"><img src="{{ email_icon }}" width="12" height="12" /></td>
                    {{ endif }}
                    <td valign="middle" nowrap="nowrap">{{ data.email }}</td>
                    
                    <!-- Divider -->
                    <td valign="middle" style="padding: 0 2px;" nowrap="nowrap">|</td>
                    
                    <!-- Phone -->
                    {{ if phone_icon }}
                    <td valign="middle" style="padding-right: 2px;" nowrap="nowrap"><img src="{{ phone_icon }}" width="11" height="11" /></td>
                    {{ endif }}
                    <td valign="middle" nowrap="nowrap">{{ data.phone }}</td>
                    
                    <!-- Web -->
                    {{ if web_icon }}
                    <td valign="middle" style="padding: 0 2px;" nowrap="nowrap">|</td>
                    <td valign="middle" style="padding-right: 2px;" nowrap="nowrap"><img src="{{ web_icon }}" width="11" height="11" /></td>
                    <td valign="middle" nowrap="nowrap">{{ data.web }}</td>
                    {{ endif }}
                </tr>
            </table>
        </td>
    </tr>
</table>