import { useEffect, useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import { svg2pdf } from 'svg2pdf.js';
const DEFAULT_THEMES = [
    {
        id: 'default',
        name: 'Default Slate',
        globals: {
            primary: '#1f2937',
            secondary: '#6b7280',
            accent: '#0d6efd',
            text_dark: '#111827',
            text_muted: '#6b7280',
        },
        typography: {
            font_family_base: 'helvetica',
            font_family_heading: 'helvetica',
            font_family_accent: 'courier',
        },
        decorations: [],
        svg_defs: [],
    },
    {
        id: 'teal',
        name: 'Teal Campus',
        globals: {
            primary: '#0f766e',
            secondary: '#115e59',
            accent: '#14b8a6',
            text_dark: '#0f172a',
            text_muted: '#475569',
        },
        typography: {
            font_family_base: 'helvetica',
            font_family_heading: 'helvetica',
            font_family_accent: 'courier',
        },
        decorations: [
            '<rect x="0" y="0" width="100%" height="2.2" fill="#14b8a6" opacity="0.85" />',
        ],
        svg_defs: [],
    },
    {
        id: 'cobalt',
        name: 'Cobalt Academic',
        globals: {
            primary: '#1e40af',
            secondary: '#1d4ed8',
            accent: '#f59e0b',
            text_dark: '#111827',
            text_muted: '#64748b',
        },
        typography: {
            font_family_base: 'helvetica',
            font_family_heading: 'helvetica',
            font_family_accent: 'courier',
        },
        decorations: [],
        svg_defs: [],
    },
];

const DEFAULT_THEME = {
    globals: {
        accent: '#0d6efd',
        primary: '#1f2937',
        secondary: '#6b7280',
    },
    typography: {
        font_family_base: 'helvetica',
    },
    fonts: [
        // Self-host under /fonts/*.ttf to avoid CORS or Google Fonts CSS issues
        // { family: 'Inter', style: 'normal', url: '/fonts/Inter-Regular.ttf' },
        // { family: 'Inter', style: 'bold', url: '/fonts/Inter-Bold.ttf' },
    ],
};
const DEFAULT_FONT_FAMILY = 'helvetica';
const DEFAULT_PHOTO_PLACEHOLDER =
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' +
        '<rect width="64" height="64" fill="#e5e7eb"/>' +
        '<circle cx="32" cy="24" r="11" fill="#9ca3af"/>' +
        '<path d="M12 58c2-11 11-18 20-18s18 7 20 18" fill="#9ca3af"/>' +
        '</svg>'
    );

function inferFieldMeta(key) {
    if (/photo|image|avatar|logo|img/i.test(key)) {
        return { scope: 'row', type: 'image', default: '' };
    }
    if (/^font_|_font/i.test(key)) {
        return { scope: 'system', type: 'font', default: 'helvetica' };
    }
    if (/date|dob|expiry/i.test(key)) {
        return { scope: 'batch', type: 'date', default: '' };
    }
    return { scope: 'row', type: 'text', default: '' };
}

function extractFieldsFromManifest(manifest) {
    const keys = Array.isArray(manifest?.tokens) ? manifest.tokens : [];
    const cfgMap = manifest?.token_config && typeof manifest.token_config === 'object'
        ? manifest.token_config
        : {};

    const allKeys = Array.from(new Set([...keys, ...Object.keys(cfgMap)]));
    const batchFields = [];
    const rowFields = [];
    const defaultsMap = {};

    allKeys.forEach((key) => {
        const inferred = inferFieldMeta(key);
        const cfg = cfgMap[key] || {};
        const scope = cfg.scope || inferred.scope;
        const type = cfg.type || inferred.type;

        if (scope === 'system') return;

        const field = {
            key,
            label: cfg.label || key.replace(/_/g, ' '),
            type,
            default: cfg.default ?? inferred.default,
            required: Boolean(cfg.required),
            input_scope: scope,
        };

        defaultsMap[key] = field.default;
        if (scope === 'row') {
            rowFields.push(field);
        } else {
            batchFields.push(field);
        }
    });

    return { batchFields, rowFields, defaultsMap };
}

function toPdfFont(family = '') {
    const clean = String(family || '').split(',')[0].replace(/['"]/g, '').trim().toLowerCase();
    if (/mono|courier|inconsolata|cousine/.test(clean)) return 'courier';
    if (/serif|garamond|lora|merriweather|playfair|times/.test(clean)) return 'times';
    return 'helvetica';
}

function normalizeSvgLayerContent(rawSvg, tokens, theme, rowIndex, layerIdx, forPdf) {
    let out = String(rawSvg || '')
        .replace(/<\?xml[\s\S]*?\?>/gi, '')
        .trim();
    // Fix malformed quote in watermark style from earlier exports: font-family:'{{font_secondary}};
    out = out.replace(/font-family:\s*'\{\{([^}]+)\}\}(?!')/gi, "font-family:'{{$1}}'");

    // Strip heavy Inkscape blur filters that hide text in preview or diverge in svg2pdf
    out = out
        .replace(/<filter\b[^>]*>[\s\S]*?<\/filter>/gi, '')
        .replace(/\s*filter\s*:\s*url\([^)]*\)\s*;?/gi, '')
        .replace(/\s+filter=["']url\([^)]*\)["']/gi, '');

    // Decode %7B%7B...%7D%7D if present
    out = out.replace(/%7B%7B([^}]+?)%7D%7D/gi, (_, inner) => `{{${decodeURIComponent(inner)}}}`);

    // Replace {{tokens}}
    out = out.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, key) => {
        const k = key.trim();
        if (/^font_|_font/i.test(k)) {
            const val = tokens[k] || theme?.typography?.font_family_base || 'helvetica';
            return forPdf ? toPdfFont(val) : String(val).replace(/['"]/g, '');
        }
        if (/photo|image|avatar|logo|img/i.test(k)) {
            const val = tokens[k];
            return val && String(val).trim() ? String(val) : DEFAULT_PHOTO_PLACEHOLDER;
        }
        const val = tokens[k];
        return val === undefined || val === null ? '' : String(val);
    });

    // Scope gradient IDs per row/layer and make coordinates svg2pdf-safe
    const gradId = `hdr_grad_${rowIndex}_${layerIdx}`;
    const gPrimary = theme?.globals?.primary || '#1e3a8a';
    const gSecondary = theme?.globals?.secondary || '#2563eb';
    const gAccent = theme?.globals?.accent || '#0ea5e9';

    out = out
        .replace(/id=["']book_label_header_grad_[^"']*["']/gi, `id="${gradId}"`)
        .replace(/url\(#book_label_header_grad_[^)]*\)/gi, `url(#${gradId})`)
        .replace(/#1e3a8a/gi, gPrimary)
        .replace(/#2563eb/gi, gSecondary)
        .replace(/#0ea5e9/gi, gAccent);

    // Remove inline style fill override on path2 so svg2pdf uses the themed linearGradient
    out = out.replace(
        /(<path\b[^>]*id=["']path2["'][^>]*?)\s+style=["'][^"']*["']/i,
        '$1'
    );

    const vbMatch = out.match(/viewBox=["']([^"']+)["']/i);
    const viewBox = vbMatch ? vbMatch[1] : '0 0 99.1 67.7';
    const innerMatch = out.match(/^<svg\b[^>]*>([\s\S]*)<\/svg>$/i);
    const inner = innerMatch ? innerMatch[1] : out;

    return { gradId, gPrimary, gSecondary, gAccent, viewBox, inner };
}

function buildCompositeSvg(manifest, _side, tokens, rowIndex = 0, theme = DEFAULT_THEMES[0], forPdf = false) {
    const width = Number(manifest?.dimensions?.width_mm) || 99.1;
    const height = Number(manifest?.dimensions?.height_mm) || 67.7;
    const layers = Array.isArray(manifest?.layers) ? manifest.layers : [];

    const defs = [];
    const body = [];

    layers.forEach((layer, idx) => {
        if (!layer || layer.is_visible === false) return;
        const type = layer.type || 'text';
        const x = Number(layer.x ?? 0);
        const y = Number(layer.y ?? 0);

        if (type === 'svg') {
            const w = Number(layer.width ?? width);
            const h = Number(layer.height ?? height);
            const { gradId, gPrimary, gSecondary, viewBox, inner } = normalizeSvgLayerContent(
                layer.svgContent || '',
                tokens,
                theme,
                rowIndex,
                idx,
                forPdf
            );

            if (inner.includes(`url(#${gradId})`)) {
                defs.push(
                    `<linearGradient id="${gradId}" x1="0" y1="0" x2="1" y2="0">` +
                    `<stop offset="0" stop-color="${gPrimary}"/>` +
                    `<stop offset="1" stop-color="${gSecondary}"/>` +
                    `</linearGradient>`
                );
            }

            body.push(
                `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="${viewBox}" preserveAspectRatio="xMidYMid meet">${inner}</svg>`
            );
            return;
        }

        if (type === 'circular_text') {
            const cx = Number(layer.cx ?? width / 2);
            const cy = Number(layer.cy ?? height / 2);
            const r = Math.max(1, Number(layer.radius ?? 18));
            const sweep = layer.position === 'bottom' ? 0 : 1;
            const anchor = layer.align === 'left' ? 'start' : layer.align === 'right' ? 'end' : 'middle';
            const offset = layer.align === 'left' ? '0%' : layer.align === 'right' ? '100%' : '50%';
            const pathId = `arc_${rowIndex}_${idx}`;
            const d = `M ${cx - r},${cy} A ${r},${r} 0 1,${sweep} ${cx + r},${cy}`;
            const text = String(layer.content || '').replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, k) => tokens[k.trim()] ?? '');
            const color = layer.color || theme?.globals?.primary || '#1e3a8a';

            defs.push(`<path id="${pathId}" d="${d}" fill="none" />`);
            body.push(
                `<text font-size="${Number(layer.fontSize ?? 6)}" fill="${color}" text-anchor="${anchor}"><textPath href="#${pathId}" startOffset="${offset}">${text}</textPath></text>`
            );
            return;
        }

        const text = String(layer.content || '').replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, k) => tokens[k.trim()] ?? '');
        const anchor = layer.align === 'center' ? 'middle' : layer.align === 'right' ? 'end' : 'start';
        const fontSize = Number(layer.fontSize ?? 12) / 2;
        const color = layer.color || theme?.globals?.text_dark || '#111827';
        body.push(`<text x="${x}" y="${y}" font-size="${fontSize}" fill="${color}" text-anchor="${anchor}">${text}</text>`);
    });

    const defsXml = defs.length ? `<defs>${Array.from(new Set(defs)).join('')}</defs>` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${width} ${height}" width="${width}mm" height="${height}mm">${defsXml}${body.join('')}</svg>`;
}
export function resolveFontTokens(input = '', themeTypography = {}) {
    const baseFont =
        themeTypography?.font_family_base ||
        themeTypography?.fontFamilyBase ||
        DEFAULT_PDF_FONT;

    return String(input)
        .replaceAll('{{font_base}}', baseFont)
        .replaceAll('[typography.font_family_base]', baseFont);
}
function resolveFontFamily(value, themeTypography = {}) {
    const baseFont =
        themeTypography?.font_family_base ||
        themeTypography?.fontFamilyBase ||
        DEFAULT_FONT_FAMILY;

    if (!value) return baseFont;
    return String(value)
        .replaceAll('{{font_base}}', baseFont)
        .replaceAll('[typography.font_family_base]', baseFont);
}
function escapeXml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}
function renderElementMarkup(el, tokens, themeTypography) {
    const width = el._region_w ?? el.width ?? 85.6;
    const height = el._region_h ?? el.height ?? 54;
    const x = el._region_x ?? el.x ?? 0;
    const y = el._region_y ?? el.y ?? 0;

    let svg = String(el.svg_content || '')
        .replaceAll('{{width}}', String(width))
        .replaceAll('{{height}}', String(height));

    for (const [key, spec] of Object.entries(tokens || {})) {
        const val = typeof spec === 'object' && spec !== null ? spec.default ?? '' : spec;
        svg = svg.replaceAll(`{{${key}}}`, String(val));
    }

    svg = resolveFontFamily(svg, themeTypography);

    const clipAttr = el._clip_enabled && el._clip_path_id
        ? ` clip-path="url(#${el._clip_path_id})"`
        : '';

    return `<g${clipAttr}><g transform="translate(${x}, ${y})">${svg}</g></g>`;
}
function parseCsvLine(line, delimiter = ',') {
    const result = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        const next = line[i + 1];
        if (ch === '"') {
            if (inQuotes && next === '"') {
                current += '"';
                i += 1;
            } else {
                inQuotes = !inQuotes;
            }
        } else if (ch === delimiter && !inQuotes) {
            result.push(current.trim());
            current = '';
        } else {
            current += ch;
        }
    }
    result.push(current.trim());
    return result;
}

function parseCsvRows(csvText, allowedKeys = new Set()) {
    const lines = String(csvText || '')
        .replace(/\r\n/g, '\n')
        .replace(/\r/g, '\n')
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);

    if (lines.length < 2) return [];
    const delimiter = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
    const headers = parseCsvLine(lines[0], delimiter).map((h) => h.replace(/^\uFEFF/, ''));

    return lines.slice(1).map((line) => {
        const cells = parseCsvLine(line, delimiter);
        const row = {};
        headers.forEach((header, idx) => {
            if (!header) return;
            if (allowedKeys.size === 0 || allowedKeys.has(header)) {
                row[header] = cells[idx] ?? '';
            }
        });
        return row;
    });
}


function replacePlaceholders(str, tokens) {
    return String(str || '').replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, key) => {
        const k = key.trim();
        const val = tokens[k];
        return val === undefined || val === null ? '' : String(val);
    });
}

function applyThemeTokens(str, theme) {
    const globals = theme?.globals || DEFAULT_THEME.globals;
    const typography = theme?.typography || DEFAULT_THEME.typography;
    return String(str || '')
        .replaceAll('[globals.accent]', globals.accent || '#0d6efd')
        .replaceAll('[typography.font_family_base]', typography.font_family_base || 'helvetica');
}


function normalizeDefsForDoc(manifestSvgDefs = [], extraDefs = []) {
    const all = [...(Array.isArray(manifestSvgDefs) ? manifestSvgDefs : []), ...extraDefs]
        .map((d) => String(d || '').trim())
        .filter(Boolean);
    return Array.from(new Set(all));
}

function buildCompositeSvgXX(manifest, side, tokens, rowIndex = 0, theme = DEFAULT_THEME) {
    const orientation = manifest?.default_layout_format === 'vertical' ? 'vertical' : 'horizontal';
    const dims = manifest?.dimensions?.[orientation] || { width: 85.6, height: 54 };
    const width = Number(dims.width) || 85.6;
    const height = Number(dims.height) || 54;

    const sourceLayers =
        Array.isArray(manifest?.layers) && manifest.layers.length > 0
            ? manifest.layers
            : Array.isArray(manifest?.elements)
                ? manifest.elements
                : [];

    const layers = sourceLayers.filter(
        (layer) => layer && layer.is_visible !== false && (layer.side || 'front') === side
    );

    const extraDefs = [];
    const bodyParts = [];

    const resolvedFontBase =
        tokens.font_base && !String(tokens.font_base).startsWith('[')
            ? tokens.font_base
            : theme?.typography?.font_family_base || 'helvetica';

    const resolvedAccent =
        tokens.globals_accent && !String(tokens.globals_accent).startsWith('[')
            ? tokens.globals_accent
            : theme?.globals?.accent || '#0d6efd';

    layers.forEach((layer, lIdx) => {
        const layerTokens = {
            ...tokens,
            ...(layer.token_overrides || {}),
            font_base: resolvedFontBase,
            globals_accent: resolvedAccent,
        };

        const transform = layer.layer_transform || {};
        const ox = Number(transform.x ?? layer.element_overrides?.offset_x ?? layer.offset_x ?? 0);
        const oy = Number(transform.y ?? layer.element_overrides?.offset_y ?? layer.offset_y ?? 0);
        const scale = Number(transform.scale ?? layer.element_overrides?.scale ?? layer.scale ?? 1);

        const childParts = [];

        // 1. Master / root SVG for this layer & side (header gradient, frame, etc.)
        const rawRootSvg =
            typeof layer.root_svg === 'string'
                ? layer.root_svg
                : layer.root_svg?.[side] ?? layer.root_svg?.front ?? '';

        if (rawRootSvg) {
            let rootFragment = String(rawRootSvg)
                .replace(/<defs\b[^>]*\/>/gi, '')
                .replace(/<defs\b[^>]*>[\s\S]*?<\/defs>/gi, '');

            const rootTokens = {
                ...layerTokens,
                width,
                height,
                unique_id: `${rowIndex}_${lIdx}`,
            };
            rootFragment = applyThemeTokens(replacePlaceholders(rootFragment, rootTokens), theme);
            childParts.push(rootFragment);
        }

        // 2. Layer elements
        (layer.elements || []).forEach((el, eIdx) => {
            const elWidth = Number(el._region_w ?? el.width ?? width);
            const elHeight = Number(el._region_h ?? el.height ?? height);
            const elX = Number(el._region_x ?? el.x ?? 0);
            const elY = Number(el._region_y ?? el.y ?? 0);

            const localTokens = {
                ...layerTokens,
                width: elWidth,
                height: elHeight,
                unique_id: `${rowIndex}_${lIdx}_${eIdx}`,
            };

            let rawElSvg = replacePlaceholders(el.svg_content || '', localTokens);
            rawElSvg = applyThemeTokens(rawElSvg, theme);

            // Unwrap inner <svg> if present, preserving its own viewBox if it has one
            const svgMatch = rawElSvg.match(/^<svg\b([^>]*)>([\s\S]*)<\/svg>$/i);
            if (svgMatch) {
                rawElSvg = svgMatch[2];
            }

            let clipAttr = '';
            if (el._clip_enabled) {
                const manifestClipId = String(el._clip_path_id || '').trim();
                if (manifestClipId) {
                    clipAttr = ` clip-path="url(#${manifestClipId})"`;
                } else if (el._clip_shape === 'circle') {
                    const clipId = `clip_${rowIndex}_${lIdx}_${eIdx}`;
                    const cx = elX + elWidth / 2;
                    const cy = elY + elHeight / 2;
                    const r = Math.min(elWidth, elHeight) / 2;
                    extraDefs.push(
                        `<clipPath id="${clipId}" clipPathUnits="userSpaceOnUse"><circle cx="${cx}" cy="${cy}" r="${r}" /></clipPath>`
                    );
                    clipAttr = ` clip-path="url(#${clipId})"`;
                }
            }

            childParts.push(
                `<g transform="translate(${elX}, ${elY})"${clipAttr}>${rawElSvg}</g>`
            );
        });

        bodyParts.push(
            `<g data-layer="${layer.layer_key || lIdx}" transform="translate(${ox}, ${oy}) scale(${scale})">${childParts.join('')}</g>`
        );
    });

    const defsList = normalizeDefsForDoc(manifest?.svg_defs, extraDefs);

    return [
        `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${width} ${height}" width="${width}mm" height="${height}mm">`,
        defsList.length ? `<defs>${defsList.join('')}</defs>` : '',
        bodyParts.join(''),
        `</svg>`,
    ].join('');
}
async function registerFonts(doc, fonts = []) {
    for (const font of fonts) {
        if (!font?.url || !font?.family) continue;
        const res = await fetch(font.url);
        if (!res.ok) continue;
        const buf = await res.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let binary = '';
        for (let i = 0; i < bytes.length; i += 1) {
            binary += String.fromCharCode(bytes[i]);
        }
        const style = font.style || 'normal';
        const vfsName = `${font.family}-${style}.ttf`;
        doc.addFileToVFS(vfsName, btoa(binary));
        doc.addFont(vfsName, font.family, style);
    }
}

export default function StaticLabelExporter({
    exportBaseUrl = '/exports/templates',
    templateId: propTemplateId = '',
    indexUrl = '/exports/templates/index.json',
    initialSide = 'front',
}) {
    const base = exportBaseUrl.replace(/\/+$/, '');
    const [resolvedTemplateId, setResolvedTemplateId] = useState(() => {
        if (typeof window !== 'undefined') {
            const fromUrl = new URLSearchParams(window.location.search).get('templateId');
            if (fromUrl) return fromUrl;
        }
        return propTemplateId ? String(propTemplateId) : '';
    });
    useEffect(() => {
        if (propTemplateId) {
            setResolvedTemplateId(String(propTemplateId));
        }
    }, [propTemplateId]);

    useEffect(() => {
        if (typeof window === 'undefined') return;
        const syncFromUrl = () => {
            const fromUrl = new URLSearchParams(window.location.search).get('templateId');
            if (fromUrl) {
                setResolvedTemplateId(fromUrl);
            }

        };
        window.addEventListener('popstate', syncFromUrl);
        return () => window.removeEventListener('popstate', syncFromUrl);
    }, []);
    const [themes, setThemes] = useState(DEFAULT_THEMES);
    const [selectedThemeId, setSelectedThemeId] = useState('default');
    const themeList = Array.isArray(themes) && themes.length ? themes : DEFAULT_THEMES;
    const [manifest, setManifest] = useState(null);
    const [side, setSide] = useState(initialSide === 'back' ? 'back' : 'front');
    const [mode, setMode] = useState('single'); // 'single' | 'a4'
    const [batchFields, setBatchFields] = useState([]);
    const [rowFields, setRowFields] = useState([]);
    const [batchValues, setBatchValues] = useState({});
    const [rows, setRows] = useState([{}]);
    const [activeRowIndex, setActiveRowIndex] = useState(0);
    const [exporting, setExporting] = useState(false);
    const [status, setStatus] = useState('');

    useEffect(() => {
        let cancelled = false;
        async function loadManifest() {
            setStatus('');
            try {
                console.log(resolvedTemplateId);
                const res = await fetch(`${base}/${resolvedTemplateId}/manifest.json`, { cache: 'no-store' });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const data = await res.json();
                if (cancelled) return;

                setManifest(data);
                const { batchFields: bFields, rowFields: rFields, defaultsMap } =
                    extractFieldsFromManifest(data);

                setBatchFields(bFields);
                setRowFields(rFields);

                const initialBatch = {};
                bFields.forEach((f) => {
                    initialBatch[f.key] = defaultsMap[f.key] ?? '';
                });
                setBatchValues(initialBatch);

                const initialRow = {};
                rFields.forEach((f) => {
                    initialRow[f.key] = defaultsMap[f.key] ?? '';
                });
                setRows([initialRow]);
                setActiveRowIndex(0);
            } catch (err) {
                if (!cancelled) setStatus(`Failed to load manifest: ${err.message}`);
            }
        }
        loadManifest();
        return () => {
            cancelled = true;
        };
    }, [base, resolvedTemplateId]);

    const activeTheme = useMemo(
        () =>
            themes.find((t) => String(t.id) === String(selectedThemeId)) ||
            themes[0] ||
            DEFAULT_THEMES[0],
        [themes, selectedThemeId]
    );

    const activeTokens = useMemo(
        () => ({
            ...(manifest?.token_defaults
                ? Object.fromEntries(
                    Object.entries(manifest.token_defaults)
                        .filter(([k, v]) => !k.startsWith('_') && v && typeof v === 'object')
                        .map(([k, v]) => [k, v.default ?? ''])
                )
                : {}),
            'globals.primary': activeTheme?.globals?.primary || '#1f2937',
            'globals.secondary': activeTheme?.globals?.secondary || '#6b7280',
            'globals.accent': activeTheme?.globals?.accent || '#0d6efd',
            'typography.font_family_base': activeTheme?.typography?.font_family_base || 'helvetica',
            ...batchValues,
            ...(rows[activeRowIndex] || {}),
        }),
        [manifest, activeTheme, batchValues, rows, activeRowIndex]
    );

    const previewSvg = useMemo(() => {
        if (!manifest) return '';
        let cleanManifest = manifest; //escapeXml(manifest);
        const raw = buildCompositeSvg(
            cleanManifest,
            side,
            activeTokens,
            activeRowIndex,
            activeTheme,
            false
        );
        return raw.replace(
            /<svg\b([^>]*)>/i,
            '<svg$1 style="width:100%;height:auto;display:block;">'
        );
    }, [manifest, side, activeTokens, activeRowIndex, activeTheme]);
    function handleCsvUpload(e) {
        const file = e.target.files?.[0];
        if (!file) return;
        const allowed = new Set([...rowFields.map((f) => f.key), ...batchFields.map((f) => f.key)]);
        const reader = new FileReader();
        reader.onload = () => {
            const parsed = parseCsvRows(String(reader.result || ''), allowed);
            if (!parsed.length) {
                setStatus('No valid rows found in CSV.');
                return;
            }
            setRows(parsed);
            setActiveRowIndex(0);
            setMode(parsed.length > 1 ? 'a4' : 'single');
            setStatus(`Loaded ${parsed.length} row(s) from CSV.`);
        };
        reader.readAsText(file);
        e.target.value = '';
    }

    async function handleExportPdf() {
        if (!manifest) return;
        setExporting(true);
        setStatus('');

        try {
            const orientation = manifest.default_layout_format === 'vertical' ? 'vertical' : 'horizontal';
            const dims = manifest.dimensions?.[orientation] || { width: 85.6, height: 54 };
            const cardW = Number(dims.width) || 85.6;
            const cardH = Number(dims.height) || 54;

            const isA4 = mode === 'a4';
            const pageW = isA4 ? 210 : cardW;
            const pageH = isA4 ? 297 : cardH;

            const doc = new jsPDF({
                orientation: pageW >= pageH ? 'landscape' : 'portrait',
                unit: 'mm',
                format: [pageW, pageH],
            });

            await registerFonts(doc, DEFAULT_THEME.fonts);

            const parser = new DOMParser();
            //const targetRows = isA4 ? rows : [rows[activeRowIndex] || {}];

            const marginX = isA4 ? 10 : 0;
            const marginY = isA4 ? 10 : 0;
            const gapX = isA4 ? 5 : 0;
            const gapY = isA4 ? 5 : 0;
            const cols = isA4 ? Math.max(1, Math.floor((pageW - marginX * 2 + gapX) / (cardW + gapX))) : 1;
            const rowsPerPage = isA4
                ? Math.max(1, Math.floor((pageH - marginY * 2 + gapY) / (cardH + gapY)))
                : 1;
            const perPage = cols * rowsPerPage;
            const buildRowTokens = (row = {}) => ({
                ...activeTokens,
                ...batchValues,
                ...row,
            });

            const targetRows = isA4
                ? (rows.length ? rows : [buildEmptyRow(rowFields)])
                : [rows[activeRowIndex] || buildEmptyRow(rowFields)];
            console.log(targetRows);
            for (let i = 0; i < targetRows.length; i += 1) {

                const slot = i % perPage;
                if (i > 0 && slot === 0) {
                    doc.addPage([pageW, pageH], pageW >= pageH ? 'landscape' : 'portrait');
                }

                const col = slot % cols;
                const row = Math.floor(slot / cols);
                const x = marginX + col * (cardW + gapX);
                const y = marginY + row * (cardH + gapY);

                const rowTokens0 = {
                    ...activeTokens,
                    ...batchValues,
                    ...(targetRows[i] || {}),
                };
                const rowTokens = buildRowTokens(targetRows[i] || {});
                const svgString = buildCompositeSvg(manifest, side, rowTokens, i, DEFAULT_THEME);
                const svgEl = parser.parseFromString(svgString, 'image/svg+xml').documentElement;
                function sanitizeXmlAmpersands(xml) {
                    return xml.replace(
                        /&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-fA-F]+;)/g,
                        '&amp;'
                    );
                }

                const safeSvgString = sanitizeXmlAmpersands(svgString);
                const docXml = parser.parseFromString(safeSvgString, 'image/svg+xml');
                //const docXml = parser.parseFromString(svgString, 'image/svg+xml');
                const parseError = docXml.querySelector('parsererror');
                if (parseError) {
                    console.error('SVG parse error:', parseError.textContent);
                    console.error('Offending SVG:', svgString);
                    throw new Error(`Invalid SVG XML on row ${i + 1}: ${parseError.textContent?.trim()}`);
                }

                // const svgEl = docXml.documentElement;
                await svg2pdf(svgEl, doc, { x, y, width: cardW, height: cardH });
            }

            const blob = doc.output('blob');
            const url = URL.createObjectURL(blob);
            window.open(url, '_blank', 'noopener,noreferrer');
            setStatus(`Exported ${targetRows.length} label(s) to PDF.`);
        } catch (err) {
            setStatus(`PDF export failed: ${err.message}`);
        } finally {
            setExporting(false);
        }
    }

    return (
        <div className="container py-4">
            <h1 className="h4 mb-3">{manifest?.title || `Template #${resolvedTemplateId}`}</h1>

            <div className="row g-4">
                <div className="col-lg-4">
                    <div className="card shadow-sm">
                        <div className="card-body">
                            <div className="mb-3">
                                <label className="form-label fw-semibold">Side</label>
                                <select className="form-select" value={side} onChange={(e) => setSide(e.target.value)}>
                                    <option value="front">Front</option>
                                    <option value="back">Back</option>
                                </select>
                            </div>

                            <div className="mb-3">
                                <label className="form-label fw-semibold">PDF Mode</label>
                                <select className="form-select" value={mode} onChange={(e) => setMode(e.target.value)}>
                                    <option value="single">Single Label</option>
                                    <option value="a4">A4 Sheet</option>
                                </select>
                            </div>

                            {batchFields.map((field) => (
                                <div className="mb-3" key={field.key}>
                                    <label className="form-label fw-semibold">{field.label}</label>
                                    <input
                                        type="text"
                                        className="form-control form-control-sm"
                                        value={batchValues[field.key] ?? ''}
                                        onChange={(e) =>
                                            setBatchValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                                        }
                                    />
                                </div>
                            ))}

                            {rowFields.map((field) => (
                                <div className="mb-3" key={field.key}>
                                    <label className="form-label fw-semibold">{field.label} (Row {activeRowIndex + 1})</label>
                                    <input
                                        type="text"
                                        className="form-control form-control-sm"
                                        value={rows[activeRowIndex]?.[field.key] ?? ''}
                                        onChange={(e) => {
                                            const val = e.target.value;
                                            setRows((prev) =>
                                                prev.map((r, idx) => (idx === activeRowIndex ? { ...r, [field.key]: val } : r))
                                            );
                                        }}
                                    />
                                </div>
                            ))}

                            <div className="d-grid gap-2">
                                <label className="btn btn-outline-primary">
                                    Upload CSV ({rows.length} row{rows.length === 1 ? '' : 's'})
                                    <input type="file" accept=".csv,text/csv" hidden onChange={handleCsvUpload} />
                                </label>

                                <button
                                    type="button"
                                    className="btn btn-success"
                                    disabled={!manifest || exporting}
                                    onClick={handleExportPdf}
                                >
                                    {exporting ? 'Generating PDF...' : 'Export PDF'}
                                </button>
                            </div>

                            {status && <div className="alert alert-info mt-3 mb-0 small">{status}</div>}
                        </div>
                    </div>
                </div>

                <div className="col-lg-8">
                    <div className="d-flex flex-wrap gap-2">
                        {themeList.map((th) => {
                            const isActive = String(th.id) === String(activeTheme.id);
                            const g = th.globals || {};
                            return (
                                <button
                                    key={th.id}
                                    type="button"
                                    className={`btn btn-sm d-flex align-items-center gap-2 ${isActive ? 'btn-dark' : 'btn-outline-secondary'
                                        }`}
                                    onClick={() => setSelectedThemeId(th.id)}
                                >
                                    <span className="d-inline-flex gap-1">
                                        <span
                                            style={{
                                                width: 12,
                                                height: 12,
                                                borderRadius: 2,
                                                backgroundColor: g.primary || '#1f2937',
                                                display: 'inline-block',
                                            }}
                                        />
                                        <span
                                            style={{
                                                width: 12,
                                                height: 12,
                                                borderRadius: 2,
                                                backgroundColor: g.accent || '#0d6efd',
                                                display: 'inline-block',
                                            }}
                                        />
                                    </span>
                                    <span>{th.name}</span>
                                </button>
                            );
                        })}
                    </div>
                    <div className="card shadow-sm">
                        <div className="card-body d-flex justify-content-center align-items-center p-4">
                            {previewSvg ? (
                                <div
                                    style={{ width: '100%', maxWidth: '520px' }}
                                    dangerouslySetInnerHTML={{ __html: previewSvg }}
                                />
                            ) : (
                                <div className="text-muted small">Loading exported template...</div>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}