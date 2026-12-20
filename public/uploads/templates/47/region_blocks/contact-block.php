<svg width="{{width}}mm" height="{{height}}mm" viewBox="0 0 {{width}} {{height}}" xmlns="http://www.w3.org/2000/svg">
    <!-- Background Box -->
    <rect x="0" y="0" width="{{width}}" height="{{height}}" fill="{{background_color}}" rx="{{border_radius}}" ry="{{border_radius}}" />
    
    <!-- Inline Contact Details with Bullet Separators -->
    <text x="2" y="55%" dominant-baseline="middle" font-family="tork_1792234983" font-size="2.5" fill="{{text_color}}">
        {{data.email}} • {{data.phone}} • {{data.web}}
    </text>
</svg>