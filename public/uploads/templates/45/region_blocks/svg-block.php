<svg width="200" height="100" xmlns="http://www.w3.org/2000/svg">
    <!-- Dynamic background fill and rectangle dimensions -->
    <rect x="0" y="0" 
          :width="selectedLayer.width" 
          :height="selectedLayer.height" 
          :fill="selectedLayer.bgColor || '#f3f4f6'" />

    <!-- Dynamic text value and position -->
    <text :x="selectedLayer.x" 
          :y="selectedLayer.y" 
          :fill="selectedLayer.textColor" 
          x-text="selectedLayer.textValue">
    </text>
</svg>

<svg width="0" height="0" style="display:none;">
    <defs>
        <g id="star-icon">
            <polygon points="10,0 13,7 20,7 15,12 17,19 10,15 3,19 5,12 0,7 7,7" fill="#f59e0b"/>
        </g>
    </defs>
</svg>

<!-- Instantiate dynamically in HTML -->
<svg width="24" height="24">
    <use href="#star-icon" />
</svg>

    $svgTemplate = '
<svg width="{{width}}mm" height="{{height}}mm" viewBox="0 0 {{width}} {{height}}" xmlns="http://www.w3.org/2000/svg">
    <!-- Explicit numeric dimensions instead of 100% -->
    <rect x="0" y="0" width="{{width}}" height="{{height}}" fill="{{bg_color}}"/>
    
    <!-- Local SVG coordinates for text (relative to this SVG box) -->
    <text x="10" y="25" font-family="helvetica" font-size="14" fill="{{text_color}}">
        {{student_name}}
    </text>
    
    <text x="10" y="40" font-family="helvetica" font-size="10" fill="#666666">
        ID: {{student_id}}
    </text>
</svg>';

            // Pass dynamic data
            $data = [
                '{{width}}' => $wMm,       // e.g., 85.5
                '{{height}}' => $hMm,      // e.g., 54
                '{{bg_color}}' => '#d4f4d5',  // 6-digit hex code
                '{{text_color}}' => '#1e3a8a',
                '{{student_name}}' => 'Manisha Pandey G',
                '{{student_id}}' => '34'
            ];

            $dynamicSvg = str_replace(array_keys($data), array_values($data), $svgTemplate);

            // Render SVG at your desired template position on the PDF page
            //$pdf->ImageSVG('@' . $dynamicSvg, $x = 10, $y = 10, $w = $wMm, $h = $hMm);
            $dynamicSvg1 = '
<svg width="85.5mm" height="54mm" viewBox="0 0 85.5 54" xmlns="http://www.w3.org/2000/svg">
    <!-- Solid background rect with explicit dimensions and presentation attributes -->
    <rect x="0" y="0" width="85.5" height="54" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1"/>
    
    <text x="10" y="25" font-family="helvetica" font-size="14" fill="#1e3a8a">
        Student Badge
    </text>
</svg>';


          //  $pdf->ImageSVG('@' . $dynamicSvg1, $x = 10, $y = 10, $w = 85.5, $h = 54);
            // Send directly to TCPDF without saving a file
            //$pdf->ImageSVG('@' . $dynamicSvg, $x = 2, $y = 20, $w = 55, $h = 0);

            // 1. Draw solid PDF background rectangle first (Coordinates in mm)
            // $pdf->SetFillColor(59, 130, 246); // RGB for #3b82f6
            //$pdf->Rect($x = 10, $y = 10, $w = 85.5, $h = 54, 'F'); // 'F' = Fill

            // 2. Render SVG over the background
            //  $pdf->ImageSVG('@' . $dynamicSvg, $x = 10, $y = 10, $w = 85.5, $h = 54);
          //  $renderedHtml = $templatingEngine->render($blockMarkup, $templateValues);
          $data1 = [
             'data' => $blockData,
                '{{width}}' => $wMm,       // e.g., 85.5
                '{{height}}' => $hMm,      // e.g., 54
                '{{bg_color}}' => '#63184a',  // 6-digit hex code
                '{{text_color}}' => '#eaecf3',
                '{{student_name}}' => 'Manisha Pandey G',
                '{[student_id}}' => '34'
            ];
  $pdf->ImageSVG('@' . $dynamicSvg, $x = $xMm, $y = $yMm, $w = $wMm, $h = $hMm);