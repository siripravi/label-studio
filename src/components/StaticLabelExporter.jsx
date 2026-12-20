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

function buildEmptyRow(rowFields = []) {
  const obj = {};
  rowFields.forEach((f) => {
    obj[f.key] = f.default ?? '';
  });
  return obj;
}

function buildSampleCsv(rowFields = []) {
  const headers = rowFields.map((f) => f.key);
  const sampleRow = rowFields.map((f) => {
    const val = String(f.default ?? '');
    return val.includes(',') || val.includes('"')
      ? `"${val.replace(/"/g, '""')}"`
      : val;
  });
  return `${headers.join(',')}\n${sampleRow.join(',')}\n`;
}

function normalizeDefsForDoc(manifestSvgDefs = [], themeDefs = [], extraDefs = []) {
  const all = [
    ...(Array.isArray(manifestSvgDefs) ? manifestSvgDefs : []),
    ...(Array.isArray(themeDefs) ? themeDefs : []),
    ...extraDefs,
  ]
    .map((d) => String(d || '').trim())
    .filter(Boolean);
  return Array.from(new Set(all));
}

function extractFieldsFromManifest(manifest) {
  const tokenDefaults = manifest?.token_defaults || {};
  const batchFields = [];
  const rowFields = [];
  const defaultsMap = {};

  Object.entries(tokenDefaults).forEach(([key, def]) => {
    if (key.startsWith('_') || !def || typeof def !== 'object') return;
    const field = {
      key,
      label: def.label || key,
      type: def.type || 'text',
      default: def.default ?? '',
      required: Boolean(def.required),
      input_scope: def.input_scope || 'batch',
    };
    defaultsMap[key] = field.default;
    if (field.input_scope === 'row') {
      rowFields.push(field);
    } else if (field.input_scope !== 'system') {
      batchFields.push(field);
    }
  });

  return { batchFields, rowFields, defaultsMap };
}

function extractThemesFromManifest(manifest) {
  const rawThemes = Array.isArray(manifest?.themes)
    ? manifest.themes
    : Array.isArray(manifest?.theme_presets)
      ? manifest.theme_presets
      : [];

  if (!rawThemes.length) return DEFAULT_THEMES;

  return rawThemes.map((th, idx) => {
    const globals = th?.globals || th?.tokens?.globals || {};
    const typography = th?.typography || th?.tokens?.typography || {};
    const decorations = Array.isArray(th?.decorations)
      ? th.decorations
      : Array.isArray(th?.region_decorations)
        ? th.region_decorations
        : th?.decoration_svg
          ? [th.decoration_svg]
          : [];

    return {
      id: th?.id ?? `theme_${idx}`,
      name: th?.name || th?.title || `Theme ${idx + 1}`,
      globals: {
        primary: globals.primary || '#1f2937',
        secondary: globals.secondary || '#6b7280',
        accent: globals.accent || '#0d6efd',
        text_dark: globals.text_dark || '#111827',
        text_muted: globals.text_muted || '#6b7280',
      },
      typography: {
        font_family_base: typography.font_family_base || 'helvetica',
        font_family_heading: typography.font_family_heading || typography.font_family_base || 'helvetica',
        font_family_accent: typography.font_family_accent || 'courier',
      },
      decorations,
      svg_defs: Array.isArray(th?.svg_defs) ? th.svg_defs : [],
    };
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
  const globals = theme?.globals || {};
  const typography = theme?.typography || {};

  const map = {
    '[globals.primary]': globals.primary || '#1e40af',
    '[globals.secondary]': globals.secondary || '#0f766e',
    '[globals.accent]': globals.accent || '#f59e0b',
    '[globals.text_dark]': globals.text_dark || '#111827',
    '[globals.text_muted]': globals.text_muted || '#6b7280',
    '[typography.font_family_heading]': typography.font_family_heading || 'helvetica',
    '[typography.font_family_base]': typography.font_family_base || 'helvetica',
    '[typography.font_family_accent]': typography.font_family_accent || 'courier',
  };

  let out = String(str || '');
  for (const [token, value] of Object.entries(map)) {
    out = out.replaceAll(token, value);
  }
  return out;
}

function buildCompositeSvg(manifest, side, tokens, rowIndex = 0, theme = DEFAULT_THEMES[0]) {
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
      'globals.primary': theme?.globals?.primary || tokens['globals.primary'] || '#1f2937',
      'globals.secondary': theme?.globals?.secondary || tokens['globals.secondary'] || '#6b7280',
      'globals.accent': resolvedAccent,
      'globals.text_dark': theme?.globals?.text_dark || '#111827',
      'globals.text_muted': theme?.globals?.text_muted || '#6b7280',
      'typography.font_family_base': resolvedFontBase,
      'typography.font_family_heading': theme?.typography?.font_family_heading || resolvedFontBase,
      font_base: resolvedFontBase,
      globals_accent: resolvedAccent,
    };

    const transform = layer.layer_transform || {};
    const ox = Number(transform.x ?? layer.element_overrides?.offset_x ?? layer.offset_x ?? 0);
    const oy = Number(transform.y ?? layer.element_overrides?.offset_y ?? layer.offset_y ?? 0);
    const scale = Number(transform.scale ?? layer.element_overrides?.scale ?? layer.scale ?? 1);

    const childParts = [];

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

    (layer.elements || []).forEach((el, eIdx) => {
      const elWidth = Number(el.width ?? el._region_w ?? width);
      const elHeight = Number(el.height ?? el._region_h ?? height);
      const elX = Number(el.x ?? el._region_x ?? 0);
      const elY = Number(el.y ?? el._region_y ?? 0);

      const localTokens = {
        ...layerTokens,
        width: elWidth,
        height: elHeight,
        unique_id: `${rowIndex}_${lIdx}_${eIdx}`,
      };

      let rawElSvg = replacePlaceholders(el.svg_content || '', localTokens);
      rawElSvg = applyThemeTokens(rawElSvg, theme);

      const svgMatch = rawElSvg.match(/^<svg\b([^>]*)>([\s\S]*)<\/svg>$/i);
      if (svgMatch) {
        rawElSvg = svgMatch[2];
      }

      const manifestClipId = el._clip_enabled ? String(el._clip_path_id || '').trim() : '';

      if (manifestClipId) {
        childParts.push(
          `<g clip-path="url(#${manifestClipId})"><g transform="translate(${elX}, ${elY})">${rawElSvg}</g></g>`
        );
      } else {
        let clipAttr = '';
        if (el._clip_enabled && el._clip_shape === 'circle') {
          const clipId = `clip_${rowIndex}_${lIdx}_${eIdx}`;
          const cx = elX + elWidth / 2;
          const cy = elY + elHeight / 2;
          const r = Math.min(elWidth, elHeight) / 2;
          extraDefs.push(
            `<clipPath id="${clipId}" clipPathUnits="userSpaceOnUse"><circle cx="${cx}" cy="${cy}" r="${r}" /></clipPath>`
          );
          clipAttr = ` clip-path="url(#${clipId})"`;
        }

        childParts.push(
          `<g transform="translate(${elX}, ${elY})"${clipAttr}>${rawElSvg}</g>`
        );
      }
    });

    bodyParts.push(
      `<g data-layer="${layer.layer_key || lIdx}" transform="translate(${ox}, ${oy}) scale(${scale})">${childParts.join('')}</g>`
    );
  });

  // Manifest-level + theme-level decorations
  const manifestDecorations = Array.isArray(manifest?.region_decorations)
    ? manifest.region_decorations
    : [];
  const themeDecorations = Array.isArray(theme?.decorations) ? theme.decorations : [];

  [...manifestDecorations, ...themeDecorations].forEach((dec, dIdx) => {
    const rawDec =
      typeof dec === 'string'
        ? dec
        : dec?.svg || dec?.svg_content || '';
    if (!rawDec) return;
    const decTokens = {
      ...tokens,
      'globals.primary': theme?.globals?.primary || '#1f2937',
      'globals.secondary': theme?.globals?.secondary || '#6b7280',
      'globals.accent': theme?.globals?.accent || '#0d6efd',
      width,
      height,
      unique_id: `dec_${rowIndex}_${dIdx}`,
    };
    const rendered = applyThemeTokens(replacePlaceholders(rawDec, decTokens), theme);
    bodyParts.push(`<g data-decoration="${dIdx}">${rendered}</g>`);
  });

  const defsList = normalizeDefsForDoc(manifest?.svg_defs, theme?.svg_defs, extraDefs);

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
 // templateId = 3,
  initialSide = 'front',
}) {
  const base = exportBaseUrl.replace(/\/+$/, '');
const templateId = new URLSearchParams(window.location.search).get("templateId")
  const [manifest, setManifest] = useState(null);
  const [themes, setThemes] = useState(DEFAULT_THEMES);
  const [selectedThemeId, setSelectedThemeId] = useState('default');
  const [side, setSide] = useState(initialSide === 'back' ? 'back' : 'front');
  const [mode, setMode] = useState('single'); // 'single' | 'a4'
  const [batchFields, setBatchFields] = useState([]);
  const [rowFields, setRowFields] = useState([]);
  const [batchValues, setBatchValues] = useState({});
  const [rows, setRows] = useState([{}]);
  const [activeRowIndex, setActiveRowIndex] = useState(0);
  const [isDataModalOpen, setIsDataModalOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function loadManifest() {
      setStatus('');
      try {
        const res = await fetch(`${base}/${templateId}/manifest.json`, { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (cancelled) return;

        setManifest(data);
        const extractedThemes = extractThemesFromManifest(data);
        setThemes(extractedThemes);

        const defaultThemeId =
          data?.token_defaults?._theme_id?.default ??
          data?.default_theme_id ??
          extractedThemes[0]?.id ??
          'default';
        const matchedTheme =
          extractedThemes.find((t) => String(t.id) === String(defaultThemeId)) || extractedThemes[0];
        setSelectedThemeId(matchedTheme.id);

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
  }, [base, templateId]);

  const activeTheme = useMemo(
    () => themes.find((t) => String(t.id) === String(selectedThemeId)) || themes[0] || DEFAULT_THEMES[0],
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
    return buildCompositeSvg(manifest, side, activeTokens, activeRowIndex, activeTheme);
  }, [manifest, side, activeTokens, activeRowIndex, activeTheme]);

  function handleDownloadSampleCsv() {
    const csvContent = buildSampleCsv(rowFields);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `template-${templateId}-${side}-sample.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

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
      const normalized = parsed.map((r) => ({ ...buildEmptyRow(rowFields), ...r }));
      setRows(normalized);
      setActiveRowIndex(0);
      setMode(normalized.length > 1 ? 'a4' : 'single');
      setStatus(`Loaded ${normalized.length} row(s) from CSV.`);
    };
    reader.readAsText(file);
    e.target.value = '';
  }

  function handleImageDataUrl(tokenKey, file) {
    if (!file || !tokenKey) return;
    const reader = new FileReader();
    reader.onload = () => {
      setBatchValues((prev) => ({
        ...prev,
        [tokenKey]: String(reader.result || ''),
      }));
    };
    reader.readAsDataURL(file);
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

      await registerFonts(doc, activeTheme?.fonts || []);

      const parser = new DOMParser();
      const targetRows = isA4 ? rows : [rows[activeRowIndex] || {}];

      const marginX = isA4 ? 10 : 0;
      const marginY = isA4 ? 10 : 0;
      const gapX = isA4 ? 5 : 0;
      const gapY = isA4 ? 5 : 0;
      const cols = isA4 ? Math.max(1, Math.floor((pageW - marginX * 2 + gapX) / (cardW + gapX))) : 1;
      const rowsPerPage = isA4
        ? Math.max(1, Math.floor((pageH - marginY * 2 + gapY) / (cardH + gapY)))
        : 1;
      const perPage = cols * rowsPerPage;

      for (let i = 0; i < targetRows.length; i += 1) {
        const slot = i % perPage;
        if (i > 0 && slot === 0) {
          doc.addPage([pageW, pageH], pageW >= pageH ? 'landscape' : 'portrait');
        }

        const col = slot % cols;
        const row = Math.floor(slot / cols);
        const x = marginX + col * (cardW + gapX);
        const y = marginY + row * (cardH + gapY);

        const rowTokens = {
          ...activeTokens,
          ...batchValues,
          ...(targetRows[i] || {}),
        };

        const svgString = buildCompositeSvg(manifest, side, rowTokens, i, activeTheme);
        const svgEl = parser.parseFromString(svgString, 'image/svg+xml').documentElement;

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
      <h1 className="h4 mb-3">{manifest?.title || `Template #${templateId}`}</h1>

      <div className="row g-4">
        <div className="col-lg-4">
          <div className="card shadow-sm">
            <div className="card-body">
              <div className="mb-3">
                <label className="form-label fw-semibold">Theme Swatches</label>
                <div className="d-flex flex-wrap gap-2">
                  {themes.map((th) => {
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
              </div>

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

              <div className="d-grid gap-2">
                <button
                  type="button"
                  className="btn btn-outline-secondary"
                  disabled={!manifest}
                  onClick={() => setIsDataModalOpen(true)}
                >
                  Edit Batch &amp; CSV Rows ({rows.length})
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

      {isDataModalOpen && (
        <div
          className="modal fade show d-block"
          tabIndex="-1"
          role="dialog"
          style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}
        >
          <div className="modal-dialog modal-xl modal-dialog-scrollable">
            <div className="modal-content">
              <div className="modal-header">
                <h5 className="modal-title">Label Batch &amp; Row Data</h5>
                <button
                  type="button"
                  className="btn-close"
                  onClick={() => setIsDataModalOpen(false)}
                />
              </div>

              <div className="modal-body">
                {batchFields.length > 0 && (
                  <div className="mb-4">
                    <h6 className="fw-bold border-bottom pb-2">
                      Batch Settings (Applied to All Labels)
                    </h6>
                    <div className="row g-3">
                      {batchFields.map((field) => {
                        const currentVal = batchValues[field.key] ?? '';
                        const isImage = field.type === 'image';

                        return (
                          <div className="col-md-6" key={field.key}>
                            <label className="form-label fw-semibold">
                              {field.label}
                              {field.required && <span className="text-danger ms-1">*</span>}
                            </label>

                            {isImage ? (
                              <div>
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="form-control form-control-sm"
                                  onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    if (file) handleImageDataUrl(field.key, file);
                                  }}
                                />
                                {currentVal && (
                                  <div className="d-flex align-items-center justify-content-between mt-2 small text-muted">
                                    <span className="text-truncate" style={{ maxWidth: '80%' }}>
                                      {currentVal.startsWith('data:')
                                        ? 'Uploaded image (data URL)'
                                        : currentVal}
                                    </span>
                                    <button
                                      type="button"
                                      className="btn btn-link btn-sm p-0 text-danger text-decoration-none"
                                      onClick={() =>
                                        setBatchValues((prev) => ({
                                          ...prev,
                                          [field.key]: field.default ?? '',
                                        }))
                                      }
                                    >
                                      Reset
                                    </button>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <input
                                type="text"
                                className="form-control"
                                value={currentVal}
                                placeholder={field.default || field.key}
                                onChange={(e) =>
                                  setBatchValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                                }
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3 p-3 bg-light rounded">
                  <div>
                    <div className="fw-semibold">Row Data (Per Label)</div>
                    <div className="small text-muted">
                      Columns: {rowFields.map((f) => f.key).join(', ') || 'None'}
                    </div>
                  </div>
                  <div className="d-flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-secondary"
                      onClick={handleDownloadSampleCsv}
                    >
                      Download Sample CSV
                    </button>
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
                      className="btn btn-sm btn-primary"
                      onClick={() => setRows((prev) => [...prev, buildEmptyRow(rowFields)])}
                    >
                      + Add Row
                    </button>
                  </div>
                </div>

                <div className="table-responsive">
                  <table className="table table-bordered table-sm align-middle">
                    <thead className="table-light">
                      <tr>
                        <th style={{ width: '48px' }}>#</th>
                        {rowFields.map((field) => (
                          <th key={field.key}>
                            {field.label}
                            {field.required && <span className="text-danger ms-1">*</span>}
                          </th>
                        ))}
                        <th style={{ width: '110px' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row, rIdx) => (
                        <tr
                          key={rIdx}
                          className={rIdx === activeRowIndex ? 'table-active' : ''}
                        >
                          <td>{rIdx + 1}</td>
                          {rowFields.map((field) => (
                            <td key={field.key}>
                              <input
                                type="text"
                                className="form-control form-control-sm"
                                value={row[field.key] ?? ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setRows((prev) =>
                                    prev.map((item, idx) =>
                                      idx === rIdx ? { ...item, [field.key]: val } : item
                                    )
                                  );
                                }}
                              />
                            </td>
                          ))}
                          <td className="text-nowrap">
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-info me-1"
                              onClick={() => {
                                setActiveRowIndex(rIdx);
                                setIsDataModalOpen(false);
                              }}
                            >
                              Preview
                            </button>
                            {rows.length > 1 && (
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-danger"
                                onClick={() => {
                                  setRows((prev) => prev.filter((_, idx) => idx !== rIdx));
                                  setActiveRowIndex((prev) => Math.max(0, Math.min(prev, rows.length - 2)));
                                }}
                              >
                                ×
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="modal-footer">
                <span className="me-auto small text-muted">Total labels: {rows.length}</span>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setIsDataModalOpen(false)}
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}