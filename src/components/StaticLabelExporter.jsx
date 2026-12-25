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
    fonts: [],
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

function isImageToken(key = '', type = '') {
    return type === 'image' || /photo|image|avatar|logo|img/i.test(String(key));
}

function escapeXml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

function sanitizeXmlAmpersands(xml) {
    return String(xml || '').replace(
        /&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-fA-F]+;)/g,
        '&amp;'
    );
}

function resolveDimensions(manifest) {
    const dims = manifest?.dimensions || {};
    if (Number.isFinite(Number(dims.width_mm)) && Number.isFinite(Number(dims.height_mm))) {
        return {
            width: Number(dims.width_mm),
            height: Number(dims.height_mm),
        };
    }
    const orientation = manifest?.default_layout_format === 'vertical' ? 'vertical' : 'horizontal';
    const oriented = dims[orientation] || dims.horizontal || dims.vertical || {};
    return {
        width: Number(oriented.width ?? oriented.width_mm) || 85.6,
        height: Number(oriented.height ?? oriented.height_mm) || 54,
    };
}

function hasLayerSides(manifest) {
    const layers = Array.isArray(manifest?.layers) ? manifest.layers : [];
    return layers.some((layer) => typeof layer?.side === 'string' && layer.side.trim() !== '');
}

function buildEmptyRow(rowFields = []) {
    const row = {};
    rowFields.forEach((f) => {
        row[f.key] = f.default ?? '';
    });
    return row;
}

function inferFieldMeta(key) {
    if (isImageToken(key)) {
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
    const cfgMap =
        manifest?.token_config && typeof manifest.token_config === 'object'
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
        const type = isImageToken(key, cfg.type) ? 'image' : cfg.type || inferred.type;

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
    const clean = String(family || '')
        .split(',')[0]
        .replace(/['"]/g, '')
        .trim()
        .toLowerCase();
    if (/mono|courier|inconsolata|cousine/.test(clean)) return 'courier';
    if (/serif|garamond|lora|merriweather|playfair|times/.test(clean)) return 'times';
    return 'helvetica';
}

function normalizeSvgLayerContent(rawSvg, tokens, theme, rowIndex, layerIdx, forPdf) {
    let out = String(rawSvg || '')
        .replace(/<\?xml[\s\S]*?\?>/gi, '')
        .trim();

    out = out.replace(/font-family:\s*'\{\{([^}]+)\}\}(?!')/gi, "font-family:'{{$1}}'");

    out = out
        .replace(/<filter\b[^>]*>[\s\S]*?<\/filter>/gi, '')
        .replace(/\s*filter\s*:\s*url\([^)]*\)\s*;?/gi, '')
        .replace(/\s+filter=["']url\([^)]*\)["']/gi, '');

    out = out.replace(/%7B%7B([^}]+?)%7D%7D/gi, (_, inner) => `{{${decodeURIComponent(inner)}}}`);

    out = out.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, key) => {
        const k = key.trim();
        if (/^font_|_font/i.test(k)) {
            const val = tokens[k] || theme?.typography?.font_family_base || 'helvetica';
            return escapeXml(forPdf ? toPdfFont(val) : String(val).replace(/['"]/g, ''));
        }
        if (isImageToken(k)) {
            const val = tokens[k];
            const src = val && String(val).trim() ? String(val) : DEFAULT_PHOTO_PLACEHOLDER;
            return escapeXml(src);
        }
        const val = tokens[k];
        return escapeXml(val === undefined || val === null ? '' : String(val));
    });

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

    out = out.replace(
        /(<path\b[^>]*id=["']path2["'][^>]*?)\s+style=["'][^"']*["']/i,
        '$1'
    );

    out = sanitizeXmlAmpersands(out);

    const vbMatch = out.match(/viewBox=["']([^"']+)["']/i);
    const viewBox = vbMatch ? vbMatch[1] : '0 0 99.1 67.7';
    const innerMatch = out.match(/^<svg\b[^>]*>([\s\S]*)<\/svg>$/i);
    const inner = innerMatch ? innerMatch[1] : out;

    return { gradId, gPrimary, gSecondary, gAccent, viewBox, inner };
}

function buildCompositeSvg(
    manifest,
    side,
    tokens,
    rowIndex = 0,
    theme = DEFAULT_THEMES[0],
    forPdf = false
) {
    const { width, height } = resolveDimensions(manifest);
    const layers = Array.isArray(manifest?.layers) ? manifest.layers : [];
    const showSides = hasLayerSides(manifest);

    const defs = [];
    const body = [];

    layers.forEach((layer, idx) => {
        if (!layer || layer.is_visible === false) return;
        if (showSides && (layer.side || 'front') !== side) return;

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
                    `<stop offset="0" stop-color="${escapeXml(gPrimary)}"/>` +
                    `<stop offset="1" stop-color="${escapeXml(gSecondary)}"/>` +
                    `</linearGradient>`
                );
            }

            body.push(
                `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="${escapeXml(viewBox)}" preserveAspectRatio="xMidYMid meet">${inner}</svg>`
            );
            return;
        }

        if (type === 'circular_text') {
            const cx = Number(layer.cx ?? width / 2);
            const cy = Number(layer.cy ?? height / 2);
            const r = Math.max(1, Number(layer.radius ?? 18));
            const isBottom = layer.position === 'bottom';
            const sweep = isBottom ? 0 : 1;
            // Default circular text alignment is center regardless of top/bottom placement
            const align = layer.align || 'center';
            const anchor = align === 'left' ? 'start' : align === 'right' ? 'end' : 'middle';
            const offset = align === 'left' ? '0%' : align === 'right' ? '100%' : '50%';
            const pathId = `arc_${forPdf ? 'pdf' : 'prv'}_${rowIndex}_${idx}`;
            const d = `M ${cx - r},${cy} A ${r},${r} 0 1,${sweep} ${cx + r},${cy}`;
            const rawText = String(layer.content || '').replace(
                /\{\{\s*([^}]+?)\s*\}\}/g,
                (_, k) => tokens[k.trim()] ?? ''
            );
            const color = layer.color || theme?.globals?.primary || '#1e3a8a';
            const rawFont = theme?.typography?.font_family_base || DEFAULT_FONT_FAMILY;
            const fontFamily = forPdf ? toPdfFont(rawFont) : String(rawFont).replace(/['"]/g, '');
            const fontSize = Number(layer.fontSize ?? 6);

            defs.push(`<path id="${pathId}" d="${d}" fill="none" />`);
            body.push(
                `<text font-family="${escapeXml(fontFamily)}" font-size="${fontSize}" fill="${escapeXml(color)}" text-anchor="${anchor}">` +
                `<textPath href="#${pathId}" xlink:href="#${pathId}" startOffset="${offset}">${escapeXml(rawText)}</textPath>` +
                `</text>`
            );
            return;
        }

        if (type === 'image') {
            const w = Number(layer.width ?? 24);
            const h = Number(layer.height ?? 24);
            const tokenVal = String(layer.content || '').replace(
                /\{\{\s*([^}]+?)\s*\}\}/g,
                (_, k) => tokens[k.trim()] ?? ''
            );
            const href = tokenVal.trim() || DEFAULT_PHOTO_PLACEHOLDER;
            body.push(
                `<image x="${x}" y="${y}" width="${w}" height="${h}" href="${escapeXml(href)}" preserveAspectRatio="xMidYMid meet" />`
            );
            return;
        }

        const rawText = String(layer.content || '').replace(
            /\{\{\s*([^}]+?)\s*\}\}/g,
            (_, k) => tokens[k.trim()] ?? ''
        );
        const anchor =
            layer.align === 'center' ? 'middle' : layer.align === 'right' ? 'end' : 'start';
        const fontSize = Number(layer.fontSize ?? 12) / 2;
        const color = layer.color || theme?.globals?.text_dark || '#111827';
        body.push(
            `<text x="${x}" y="${y}" font-size="${fontSize}" fill="${escapeXml(color)}" text-anchor="${anchor}">${escapeXml(rawText)}</text>`
        );
    });

    const defsXml = defs.length ? `<defs>${Array.from(new Set(defs)).join('')}</defs>` : '';
    const rawSvg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${width} ${height}" width="${width}mm" height="${height}mm">${defsXml}${body.join('')}</svg>`;
    return sanitizeXmlAmpersands(rawSvg);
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

function parseCsvRows(csvText, allowedKeys = new Set(), excludedKeys = new Set()) {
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
            if (!header || excludedKeys.has(header)) return;
            if (allowedKeys.size === 0 || allowedKeys.has(header)) {
                row[header] = cells[idx] ?? '';
            }
        });
        return row;
    });
}

function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(reader.error || new Error('Failed to read image file'));
        reader.readAsDataURL(file);
    });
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
            if (fromUrl) setResolvedTemplateId(fromUrl);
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

    // Modals
    const [showCsvModal, setShowCsvModal] = useState(false);
    const [showSvgModal, setShowSvgModal] = useState(false);
    const [copiedSvg, setCopiedSvg] = useState(false);

    const showSideControl = useMemo(() => hasLayerSides(manifest), [manifest]);

    useEffect(() => {
        let cancelled = false;
        async function loadManifest() {
            setStatus('');
            try {
                let targetId = resolvedTemplateId;
                if (!targetId && indexUrl) {
                    const idxRes = await fetch(indexUrl, { cache: 'no-store' });
                    if (idxRes.ok) {
                        const idxData = await idxRes.json();
                        if (Array.isArray(idxData) && idxData[0]?.id !== undefined) {
                            targetId = String(idxData[0].id);
                            setResolvedTemplateId(targetId);
                        }
                    }
                }
                if (!targetId) {
                    setStatus('No templateId specified.');
                    return;
                }

                const res = await fetch(`${base}/${targetId}/manifest.json`, { cache: 'no-store' });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const data = await res.json();
                if (cancelled) return;

                setManifest(data);
                if (Array.isArray(data?.themes) && data.themes.length) {
                    setThemes(data.themes);
                    setSelectedThemeId(data.themes[0].id);
                } else {
                    setThemes(DEFAULT_THEMES);
                    setSelectedThemeId('default');
                }

                const { batchFields: bFields, rowFields: rFields, defaultsMap } =
                    extractFieldsFromManifest(data);

                setBatchFields(bFields);
                setRowFields(rFields);

                const initialBatch = {};
                bFields.forEach((f) => {
                    initialBatch[f.key] = defaultsMap[f.key] ?? '';
                });
                setBatchValues(initialBatch);

                const initialRow = buildEmptyRow(rFields);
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
    }, [base, resolvedTemplateId, indexUrl]);

    const activeTheme = useMemo(
        () =>
            themeList.find((t) => String(t.id) === String(selectedThemeId)) ||
            themeList[0] ||
            DEFAULT_THEMES[0],
        [themeList, selectedThemeId]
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

    const rawCompositeSvg = useMemo(() => {
        if (!manifest) return '';
        return buildCompositeSvg(
            manifest,
            side,
            activeTokens,
            activeRowIndex,
            activeTheme,
            false
        );
    }, [manifest, side, activeTokens, activeRowIndex, activeTheme]);

    const previewSvg = useMemo(() => {
        if (!rawCompositeSvg) return '';
        return rawCompositeSvg.replace(
            /<svg\b([^>]*)>/i,
            '<svg$1 style="width:100%;height:auto;display:block;">'
        );
    }, [rawCompositeSvg]);

    async function handleImageUpload(file, onDataUrl) {
        if (!file) return;
        try {
            const dataUrl = await readFileAsDataUrl(file);
            onDataUrl(dataUrl);
        } catch (err) {
            setStatus(`Image upload failed: ${err.message}`);
        }
    }

    function handleCsvUpload(e) {
        const file = e.target.files?.[0];
        if (!file) return;
        const allowed = new Set(rowFields.map((f) => f.key));
        const excluded = new Set(batchFields.map((f) => f.key));
        const reader = new FileReader();
        reader.onload = () => {
            const parsed = parseCsvRows(String(reader.result || ''), allowed, excluded);
            if (!parsed.length) {
                setStatus('No valid row-token columns found in CSV.');
                return;
            }
            const normalized = parsed.map((r) => ({ ...buildEmptyRow(rowFields), ...r }));
            setRows(normalized);
            setActiveRowIndex(0);
            setMode(normalized.length > 1 ? 'a4' : 'single');
            setStatus(`Loaded ${normalized.length} row(s) from CSV (batch tokens remain outside CSV).`);
        };
        reader.readAsText(file);
        e.target.value = '';
    }

    function handleAddCsvRow() {
        const nextRow = buildEmptyRow(rowFields);
        setRows((prev) => {
            const updated = [...prev, nextRow];
            setActiveRowIndex(updated.length - 1);
            return updated;
        });
    }

    function handleDeleteCsvRow(index) {
        setRows((prev) => {
            if (prev.length <= 1) {
                setActiveRowIndex(0);
                return [buildEmptyRow(rowFields)];
            }
            const updated = prev.filter((_, idx) => idx !== index);
            setActiveRowIndex((cur) => Math.min(cur, updated.length - 1));
            return updated;
        });
    }

    function handleUpdateCsvCell(rowIdx, key, value) {
        setRows((prev) =>
            prev.map((r, idx) => (idx === rowIdx ? { ...r, [key]: value } : r))
        );
    }

    async function handleCopySvg() {
        if (!rawCompositeSvg) return;
        try {
            await navigator.clipboard.writeText(rawCompositeSvg);
            setCopiedSvg(true);
            setTimeout(() => setCopiedSvg(false), 1800);
        } catch {
            setStatus('Unable to copy SVG to clipboard.');
        }
    }

    async function handleExportPdf() {
        if (!manifest) return;
        setExporting(true);
        setStatus('');

        const mountHost = document.createElement('div');
        mountHost.style.position = 'fixed';
        mountHost.style.left = '-10000px';
        mountHost.style.top = '0';
        mountHost.style.visibility = 'hidden';
        document.body.appendChild(mountHost);

        try {
            const { width: cardW, height: cardH } = resolveDimensions(manifest);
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
            const marginX = isA4 ? 10 : 0;
            const marginY = isA4 ? 10 : 0;
            const gapX = isA4 ? 5 : 0;
            const gapY = isA4 ? 5 : 0;
            const cols = isA4
                ? Math.max(1, Math.floor((pageW - marginX * 2 + gapX) / (cardW + gapX)))
                : 1;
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
                ? rows.length
                    ? rows
                    : [buildEmptyRow(rowFields)]
                : [buildRowTokens(rows[activeRowIndex] || buildEmptyRow(rowFields))];

            for (let i = 0; i < targetRows.length; i += 1) {
                const slot = i % perPage;
                if (i > 0 && slot === 0) {
                    doc.addPage([pageW, pageH], pageW >= pageH ? 'landscape' : 'portrait');
                }

                const col = slot % cols;
                const row = Math.floor(slot / cols);
                const x = marginX + col * (cardW + gapX);
                const y = marginY + row * (cardH + gapY);

                const rowTokens = buildRowTokens(targetRows[i] || {});
                const svgString = buildCompositeSvg(manifest, side, rowTokens, i, activeTheme, true);
                const safeSvgString = sanitizeXmlAmpersands(svgString);
                const docXml = parser.parseFromString(safeSvgString, 'image/svg+xml');
                const parseError = docXml.querySelector('parsererror');

                if (parseError) {
                    const errText = parseError.textContent?.trim() || 'Unknown XML parse error';
                    console.error('SVG parse error:', errText);
                    console.error('Offending SVG:', safeSvgString);
                    throw new Error(`Invalid SVG XML on row ${i + 1}: ${errText}`);
                }

                const svgEl = document.importNode(docXml.documentElement, true);
                svgEl.setAttribute('width', String(cardW));
                svgEl.setAttribute('height', String(cardH));
                mountHost.replaceChildren(svgEl);

                await svg2pdf(svgEl, doc, { x, y, width: cardW, height: cardH });
            }

            const blob = doc.output('blob');
            const url = URL.createObjectURL(blob);
            window.open(url, '_blank', 'noopener,noreferrer');
            setStatus(`Exported ${targetRows.length} label(s) to PDF.`);
        } catch (err) {
            setStatus(`PDF export failed: ${err.message}`);
        } finally {
            mountHost.remove();
            setExporting(false);
        }
    }

    return (
        <div className="container py-4">
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
                <h1 className="h4 mb-0">{manifest?.name || manifest?.title || `Template #${resolvedTemplateId}`}</h1>
                <div className="d-flex flex-wrap gap-2">
                    <button
                        type="button"
                        className="btn btn-sm btn-outline-dark"
                        disabled={!rawCompositeSvg}
                        onClick={() => setShowSvgModal(true)}
                    >
                        Inspect SVG &amp; Preview
                    </button>
                    <button
                        type="button"
                        className="btn btn-sm btn-outline-primary"
                        onClick={() => setShowCsvModal(true)}
                    >
                        Manage CSV Rows ({rows.length})
                    </button>
                </div>
            </div>

            <div className="row g-4">
                <div className="col-lg-4">
                    <div className="card shadow-sm">
                        <div className="card-body">
                            {showSideControl && (
                                <div className="mb-3">
                                    <label className="form-label fw-semibold">Side</label>
                                    <select
                                        className="form-select"
                                        value={side}
                                        onChange={(e) => setSide(e.target.value)}
                                    >
                                        <option value="front">Front</option>
                                        <option value="back">Back</option>
                                    </select>
                                </div>
                            )}

                            <div className="mb-3">
                                <label className="form-label fw-semibold">PDF Mode</label>
                                <select
                                    className="form-select"
                                    value={mode}
                                    onChange={(e) => setMode(e.target.value)}
                                >
                                    <option value="single">Single Label</option>
                                    <option value="a4">A4 Sheet</option>
                                </select>
                            </div>

                            {batchFields.length > 0 && (
                                <div className="border-top pt-3 mb-3">
                                    <div className="small fw-semibold text-uppercase text-muted mb-2">
                                        Batch Tokens (Outside CSV)
                                    </div>
                                    {batchFields.map((field) => {
                                        const isImg = isImageToken(field.key, field.type);
                                        return (
                                            <div className="mb-3" key={field.key}>
                                                <label className="form-label fw-semibold">{field.label}</label>
                                                <input
                                                    type={field.type === 'date' ? 'date' : 'text'}
                                                    className="form-control form-control-sm"
                                                    value={batchValues[field.key] ?? ''}
                                                    onChange={(e) =>
                                                        setBatchValues((prev) => ({
                                                            ...prev,
                                                            [field.key]: e.target.value,
                                                        }))
                                                    }
                                                />
                                                {isImg && (
                                                    <input
                                                        type="file"
                                                        accept="image/*"
                                                        className="form-control form-control-sm mt-1"
                                                        onChange={(e) => {
                                                            const file = e.target.files?.[0];
                                                            handleImageUpload(file, (dataUrl) =>
                                                                setBatchValues((prev) => ({
                                                                    ...prev,
                                                                    [field.key]: dataUrl,
                                                                }))
                                                            );
                                                            e.target.value = '';
                                                        }}
                                                    />
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            )}

                            {rowFields.map((field) => {
                                const isImg = isImageToken(field.key, field.type);
                                return (
                                    <div className="mb-3" key={field.key}>
                                        <label className="form-label fw-semibold">
                                            {field.label} (Row {activeRowIndex + 1})
                                        </label>
                                        <input
                                            type="text"
                                            className="form-control form-control-sm"
                                            value={rows[activeRowIndex]?.[field.key] ?? ''}
                                            onChange={(e) =>
                                                handleUpdateCsvCell(activeRowIndex, field.key, e.target.value)
                                            }
                                        />
                                        {isImg && (
                                            <input
                                                type="file"
                                                accept="image/*"
                                                className="form-control form-control-sm mt-1"
                                                onChange={(e) => {
                                                    const file = e.target.files?.[0];
                                                    handleImageUpload(file, (dataUrl) =>
                                                        handleUpdateCsvCell(activeRowIndex, field.key, dataUrl)
                                                    );
                                                    e.target.value = '';
                                                }}
                                            />
                                        )}
                                    </div>
                                );
                            })}

                            <div className="d-grid gap-2">
                                <button
                                    type="button"
                                    className="btn btn-outline-primary"
                                    onClick={() => setShowCsvModal(true)}
                                >
                                    Edit CSV Rows ({rows.length})
                                </button>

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
                    <div className="d-flex flex-wrap gap-2 mb-3">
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

            {/* CSV Rows Modal */}
            {showCsvModal && (
                <>
                    <div className="modal fade show d-block" tabIndex="-1" role="dialog" aria-modal="true">
                        <div className="modal-dialog modal-xl modal-dialog-scrollable">
                            <div className="modal-content">
                                <div className="modal-header">
                                    <h5 className="modal-title">CSV Data Editor (Row Tokens Only)</h5>
                                    <button
                                        type="button"
                                        className="btn-close"
                                        onClick={() => setShowCsvModal(false)}
                                    />
                                </div>
                                <div className="modal-body">
                                    <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
                                        <div className="d-flex flex-wrap gap-2">
                                            <label className="btn btn-sm btn-outline-primary mb-0">
                                                Upload CSV
                                                <input
                                                    type="file"
                                                    accept=".csv,text/csv"
                                                    hidden
                                                    onChange={handleCsvUpload}
                                                />
                                            </label>
                                            <button
                                                type="button"
                                                className="btn btn-sm btn-success"
                                                onClick={handleAddCsvRow}
                                            >
                                                + Add Row
                                            </button>
                                        </div>
                                        {batchFields.length > 0 && (
                                            <span className="text-muted small">
                                                Batch tokens excluded from CSV:{' '}
                                                {batchFields.map((f) => f.label).join(', ')}
                                            </span>
                                        )}
                                    </div>

                                    <div className="table-responsive">
                                        <table className="table table-bordered table-sm align-middle">
                                            <thead className="table-light">
                                                <tr>
                                                    <th style={{ width: 60 }}>#</th>
                                                    {rowFields.map((f) => (
                                                        <th key={f.key}>{f.label}</th>
                                                    ))}
                                                    <th style={{ width: 120 }}>Actions</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {rows.map((r, rIdx) => (
                                                    <tr
                                                        key={rIdx}
                                                        className={rIdx === activeRowIndex ? 'table-active' : ''}
                                                    >
                                                        <td>
                                                            <button
                                                                type="button"
                                                                className="btn btn-link btn-sm p-0 text-decoration-none"
                                                                onClick={() => setActiveRowIndex(rIdx)}
                                                            >
                                                                {rIdx + 1}
                                                            </button>
                                                        </td>
                                                        {rowFields.map((f) => {
                                                            const isImg = isImageToken(f.key, f.type);
                                                            return (
                                                                <td key={f.key}>
                                                                    <input
                                                                        type="text"
                                                                        className="form-control form-control-sm"
                                                                        value={r[f.key] ?? ''}
                                                                        onChange={(e) =>
                                                                            handleUpdateCsvCell(rIdx, f.key, e.target.value)
                                                                        }
                                                                    />
                                                                    {isImg && (
                                                                        <input
                                                                            type="file"
                                                                            accept="image/*"
                                                                            className="form-control form-control-sm mt-1"
                                                                            onChange={(e) => {
                                                                                const file = e.target.files?.[0];
                                                                                handleImageUpload(file, (dataUrl) =>
                                                                                    handleUpdateCsvCell(rIdx, f.key, dataUrl)
                                                                                );
                                                                                e.target.value = '';
                                                                            }}
                                                                        />
                                                                    )}
                                                                </td>
                                                            );
                                                        })}
                                                        <td className="text-nowrap">
                                                            <button
                                                                type="button"
                                                                className="btn btn-sm btn-outline-secondary me-1"
                                                                onClick={() => setActiveRowIndex(rIdx)}
                                                            >
                                                                Preview
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="btn btn-sm btn-outline-danger"
                                                                onClick={() => handleDeleteCsvRow(rIdx)}
                                                            >
                                                                Delete
                                                            </button>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                                <div className="modal-footer">
                                    <button
                                        type="button"
                                        className="btn btn-primary"
                                        onClick={() => setShowCsvModal(false)}
                                    >
                                        Done
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                    <div className="modal-backdrop fade show" onClick={() => setShowCsvModal(false)} />
                </>
            )}

            {/* Wide SVG Source + Preview Modal */}
            {showSvgModal && (
                <>
                    <div className="modal fade show d-block" tabIndex="-1" role="dialog" aria-modal="true">
                        <div className="modal-dialog modal-xl modal-dialog-scrollable">
                            <div className="modal-content">
                                <div className="modal-header">
                                    <h5 className="modal-title">SVG Preview &amp; Plain Source</h5>
                                    <div className="d-flex align-items-center gap-2">
                                        <button
                                            type="button"
                                            className="btn btn-sm btn-outline-secondary"
                                            onClick={handleCopySvg}
                                        >
                                            {copiedSvg ? 'Copied' : 'Copy SVG'}
                                        </button>
                                        <button
                                            type="button"
                                            className="btn-close"
                                            onClick={() => setShowSvgModal(false)}
                                        />
                                    </div>
                                </div>
                                <div className="modal-body">
                                    <div className="row g-3">
                                        <div className="col-lg-6">
                                            <div className="small fw-semibold text-muted mb-2">Preview</div>
                                            <div className="border rounded bg-light p-3 d-flex justify-content-center align-items-center h-100">
                                                <div
                                                    style={{ width: '100%', maxWidth: '520px' }}
                                                    dangerouslySetInnerHTML={{ __html: previewSvg }}
                                                />
                                            </div>
                                        </div>
                                        <div className="col-lg-6">
                                            <div className="small fw-semibold text-muted mb-2">Plain SVG Content</div>
                                            <textarea
                                                className="form-control font-monospace small"
                                                rows={20}
                                                readOnly
                                                value={rawCompositeSvg}
                                            />
                                        </div>
                                    </div>
                                </div>
                                <div className="modal-footer">
                                    <button
                                        type="button"
                                        className="btn btn-secondary"
                                        onClick={() => setShowSvgModal(false)}
                                    >
                                        Close
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                    <div className="modal-backdrop fade show" onClick={() => setShowSvgModal(false)} />
                </>
            )}
        </div>
    );
}