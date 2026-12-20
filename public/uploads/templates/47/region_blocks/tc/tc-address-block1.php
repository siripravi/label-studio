<style>
    .card-header {
        background-image: url('{{header_text}}');
        background-repeat: no-repeat;
        background-size: contain;
    }
</style>

<table width="100%" height="100%" cellpadding="0" cellspacing="0"
    style="background-color: {{background_color}}; width: 100% !important; height: 100% !important; table-layout: fixed; box-sizing: border-box; margin: 0; padding: 0;">
    <tr>
        {{ if header_text }}
        <td> <img src="{{header_text}}" alt="Design Graphic" width="150" height="50">
            {{ endif }}
        </td>
    </tr>
    <tr>
        <td align="center" style="padding: 1px;background-color:{{background_color}};">

            {{ data.line1 }},
            {{ data.line2 }}
            {{ data.city }},&nbsp; {{data.state}},&nbsp; {{data.zip}}
        </td>
    </tr>
</table>