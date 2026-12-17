// ---------------------------------------------------------------------------
// Valdevra.js Scoped CSS, CSS Modules & Content-Hashed Asset Infrastructure
// Portable across Browser, Edge Workers, and Node.js (0 node:* imports)
// ---------------------------------------------------------------------------

export type ScopeMode = 'attribute' | 'class';

export interface ScopeCssOptions {
  mode?: ScopeMode;
  minify?: boolean;
}

export interface CssDiagnostic {
  level: 'warning' | 'error';
  code: string;
  message: string;
}

export interface ScopedCssResult {
  scopeId: string;
  scopeAttr: string;
  scopeSelector: string;
  css: string;
  keyframesMap: Record<string, string>;
  selectorsRewritten: number;
  rawBytes: number;
  compiledBytes: number;
  diagnostics: CssDiagnostic[];
}

export interface CssModuleResult {
  moduleName: string;
  scopeId: string;
  classes: Record<string, string>;
  css: string;
  criticalCss: string;
  rawBytes: number;
  compiledBytes: number;
  diagnostics: CssDiagnostic[];
}

export interface CriticalCssResult {
  css: string;
  matchedRules: number;
  totalRules: number;
  rawBytes: number;
  criticalBytes: number;
  savingsPct: number;
}

export type StyleLayerKind = 'base' | 'tokens' | 'layout' | 'component' | 'override';

export interface OrderedStyleLayer {
  id: string;
  layer: StyleLayerKind;
  css: string;
  priority?: number;
}

export type AssetPreloadAs = 'style' | 'script' | 'font' | 'image';

export interface AssetInputEntry {
  path: string;
  content: string | Uint8Array;
  mimeType?: string;
  preload?: boolean;
  preloadAs?: AssetPreloadAs;
}

export interface AssetManifestEntry {
  logicalPath: string;
  hashedPath: string;
  hash: string;
  bytes: number;
  mimeType: string;
  cacheControl: string;
  preloadAs?: AssetPreloadAs;
}

export interface AssetManifest {
  version: 1;
  basePath: string;
  generatedAt: string;
  totalBytes: number;
  entries: Record<string, AssetManifestEntry>;
}

const MIME_BY_EXT: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
};

const LAYER_ORDER: Record<StyleLayerKind, number> = {
  base: 0,
  tokens: 1,
  layout: 2,
  component: 3,
  override: 4,
};

function fnv1aHex(bytesOrText: string | Uint8Array): string {
  const bytes =
    typeof bytesOrText === 'string' ? new TextEncoder().encode(bytesOrText) : bytesOrText;
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function byteLengthOf(input: string | Uint8Array): number {
  return typeof input === 'string' ? new TextEncoder().encode(input).length : input.byteLength;
}

function escapeAttrValue(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function stripCssComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

export function minifyCss(css: string): string {
  return stripCssComments(css)
    .replace(/\s+/g, ' ')
    .replace(/\s*([{}:;,>+~])\s*/g, '$1')
    .replace(/;}/g, '}')
    .trim();
}

interface ParsedCssBlock {
  kind: 'rule' | 'atrule';
  prelude: string;
  body: string;
}

function parseTopLevelCssBlocks(source: string): {
  blocks: ParsedCssBlock[];
  diagnostics: CssDiagnostic[];
} {
  const clean = stripCssComments(source);
  const blocks: ParsedCssBlock[] = [];
  const diagnostics: CssDiagnostic[] = [];

  let i = 0;
  let start = 0;
  const len = clean.length;

  while (i < len) {
    const ch = clean[i];
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i++;
      while (i < len && clean[i] !== quote) {
        if (clean[i] === '\\') i++;
        i++;
      }
      i++;
      continue;
    }

    if (ch === ';' && clean.slice(start, i).trim().startsWith('@')) {
      const stmt = clean.slice(start, i + 1).trim();
      blocks.push({ kind: 'atrule', prelude: stmt, body: '' });
      i++;
      start = i;
      continue;
    }

    if (ch === '{') {
      const prelude = clean.slice(start, i).trim();
      let depth = 1;
      const bodyStart = i + 1;
      i++;
      while (i < len && depth > 0) {
        const inner = clean[i];
        if (inner === '"' || inner === "'") {
          const q = inner;
          i++;
          while (i < len && clean[i] !== q) {
            if (clean[i] === '\\') i++;
            i++;
          }
        } else if (inner === '{') {
          depth++;
        } else if (inner === '}') {
          depth--;
        }
        i++;
      }

      if (depth > 0) {
        diagnostics.push({
          level: 'error',
          code: 'CSS_UNCLOSED_BLOCK',
          message: `Unclosed CSS block near selector "${prelude.slice(0, 48)}".`,
        });
        break;
      }

      const body = clean.slice(bodyStart, i - 1).trim();
      blocks.push({
        kind: prelude.startsWith('@') ? 'atrule' : 'rule',
        prelude,
        body,
      });
      start = i;
      continue;
    }

    if (ch === '}') {
      diagnostics.push({
        level: 'error',
        code: 'CSS_UNEXPECTED_BRACE',
        message: 'Unexpected closing "}" in CSS stylesheet.',
      });
      start = i + 1;
    }

    i++;
  }

  return { blocks, diagnostics };
}

function splitSelectorList(selectorText: string): string[] {
  const selectors: string[] = [];
  let parenDepth = 0;
  let bracketDepth = 0;
  let quote: string | null = null;
  let current = '';

  for (let i = 0; i < selectorText.length; i++) {
    const ch = selectorText[i];
    if (quote) {
      current += ch;
      if (ch === '\\' && i + 1 < selectorText.length) {
        current += selectorText[++i];
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
    } else if (ch === '(') {
      parenDepth++;
      current += ch;
    } else if (ch === ')') {
      parenDepth = Math.max(0, parenDepth - 1);
      current += ch;
    } else if (ch === '[') {
      bracketDepth++;
      current += ch;
    } else if (ch === ']') {
      bracketDepth = Math.max(0, bracketDepth - 1);
      current += ch;
    } else if (ch === ',' && parenDepth === 0 && bracketDepth === 0) {
      if (current.trim()) selectors.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) selectors.push(current.trim());
  return selectors;
}

function attachScopeToSimpleSelector(part: string, scopeToken: string): string {
  const trimmed = part.trim();
  if (!trimmed) return trimmed;
  if (trimmed === ':root' || trimmed === 'html' || trimmed === 'body') {
    return trimmed;
  }
  if (trimmed === ':host') {
    return scopeToken;
  }
  if (trimmed.startsWith(':host(')) {
    const closeIdx = trimmed.lastIndexOf(')');
    if (closeIdx > 5) {
      const inner = trimmed.slice(6, closeIdx).trim();
      const rest = trimmed.slice(closeIdx + 1);
      return `${inner}${scopeToken}${rest}`;
    }
  }
  if (trimmed.startsWith(':global(')) {
    const closeIdx = trimmed.lastIndexOf(')');
    if (closeIdx > 7) {
      return `${trimmed.slice(8, closeIdx).trim()}${trimmed.slice(closeIdx + 1)}`;
    }
  }

  // Insert scope selector before trailing pseudo-classes/elements (e.g. .btn:hover::before -> .btn[data-vwf-x]:hover::before)
  let bracketDepth = 0;
  let parenDepth = 0;
  let quote: string | null = null;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '[') bracketDepth++;
    else if (ch === ']') bracketDepth = Math.max(0, bracketDepth - 1);
    else if (ch === '(') parenDepth++;
    else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1);
    else if (ch === ':' && bracketDepth === 0 && parenDepth === 0) {
      return `${trimmed.slice(0, i)}${scopeToken}${trimmed.slice(i)}`;
    }
  }
  return `${trimmed}${scopeToken}`;
}

function scopeCompoundSelector(selector: string, scopeToken: string): string {
  // Handle :global(...) or combinators while scoping target elements
  const globalMatch = /^:global\(([\s\S]+)\)$/.exec(selector.trim());
  if (globalMatch) {
    return globalMatch[1].trim();
  }

  // Split by whitespace / combinators outside brackets/parens
  const tokens: string[] = [];
  let buf = '';
  let bracketDepth = 0;
  let parenDepth = 0;
  let quote: string | null = null;

  for (let i = 0; i < selector.length; i++) {
    const ch = selector[i];
    if (quote) {
      buf += ch;
      if (ch === '\\' && i + 1 < selector.length) buf += selector[++i];
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      buf += ch;
    } else if (ch === '[') {
      bracketDepth++;
      buf += ch;
    } else if (ch === ']') {
      bracketDepth = Math.max(0, bracketDepth - 1);
      buf += ch;
    } else if (ch === '(') {
      parenDepth++;
      buf += ch;
    } else if (ch === ')') {
      parenDepth = Math.max(0, parenDepth - 1);
      buf += ch;
    } else if (
      bracketDepth === 0 &&
      parenDepth === 0 &&
      (ch === ' ' || ch === '\t' || ch === '\n' || ch === '>' || ch === '+' || ch === '~')
    ) {
      if (buf.trim()) {
        tokens.push(attachScopeToSimpleSelector(buf, scopeToken));
      }
      buf = '';
      if (ch === '>' || ch === '+' || ch === '~') {
        tokens.push(` ${ch} `);
      } else if (tokens.length > 0 && tokens[tokens.length - 1] !== ' ' && !/ [>+~] $/.test(tokens[tokens.length - 1])) {
        tokens.push(' ');
      }
    } else {
      buf += ch;
    }
  }
  if (buf.trim()) {
    tokens.push(attachScopeToSimpleSelector(buf, scopeToken));
  }
  return tokens.join('').replace(/\s+/g, ' ').trim();
}

function rewriteKeyframeReferences(body: string, keyframesMap: Record<string, string>): string {
  let out = body;
  for (const [orig, scoped] of Object.entries(keyframesMap)) {
    const escaped = orig.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(
      new RegExp(`(animation(?:-name)?\\s*:[^;]*?)\\b${escaped}\\b`, 'g'),
      `$1${scoped}`
    );
  }
  return out;
}

export function createScopeId(seed: string): string {
  return `vwf-${fnv1aHex(seed)}`;
}

export function scopeCss(
  css: string,
  componentOrSeed = 'component',
  options: ScopeCssOptions = {}
): ScopedCssResult {
  const mode: ScopeMode = options.mode ?? 'attribute';
  const scopeId = /^vwf-[a-f0-9]{8}$/i.test(componentOrSeed.trim())
    ? componentOrSeed.trim().toLowerCase()
    : createScopeId(`${componentOrSeed}:${css}`);
  const scopeAttr = `data-${scopeId}`;
  const scopeSelector = mode === 'class' ? `.${scopeId}` : `[${scopeAttr}]`;
  const rawBytes = byteLengthOf(css);

  const { blocks, diagnostics } = parseTopLevelCssBlocks(css);
  const keyframesMap: Record<string, string> = {};

  // First pass: record @keyframes names
  for (const block of blocks) {
    if (block.kind === 'atrule' && /^@(?:-webkit-)?keyframes\s+([a-zA-Z0-9_-]+)/i.test(block.prelude)) {
      const m = /^@(?:-webkit-)?keyframes\s+([a-zA-Z0-9_-]+)/i.exec(block.prelude);
      if (m?.[1]) {
        keyframesMap[m[1]] = `${m[1]}_${scopeId.slice(4)}`;
      }
    }
  }

  let selectorsRewritten = 0;

  const transformBlocks = (items: ParsedCssBlock[]): string => {
    const parts: string[] = [];
    for (const block of items) {
      if (block.kind === 'atrule') {
        if (!block.body) {
          parts.push(block.prelude);
          continue;
        }
        const kfMatch = /^(@(?:-webkit-)?keyframes\s+)([a-zA-Z0-9_-]+)(.*)$/i.exec(block.prelude);
        if (kfMatch) {
          const origName = kfMatch[2];
          const scopedName = keyframesMap[origName] ?? origName;
          parts.push(`${kfMatch[1]}${scopedName}${kfMatch[3]} {\n${block.body}\n}`);
          continue;
        }
        if (/^@(?:font-face|property|page)\b/i.test(block.prelude)) {
          parts.push(`${block.prelude} {\n  ${block.body}\n}`);
          continue;
        }
        // Conditional / grouping at-rules: @media, @supports, @container, @layer
        const inner = parseTopLevelCssBlocks(block.body);
        diagnostics.push(...inner.diagnostics);
        parts.push(`${block.prelude} {\n${transformBlocks(inner.blocks)}\n}`);
        continue;
      }

      const sels = splitSelectorList(block.prelude);
      const scopedSels = sels.map((sel) => {
        selectorsRewritten += 1;
        return scopeCompoundSelector(sel, scopeSelector);
      });
      const rewrittenBody = rewriteKeyframeReferences(block.body, keyframesMap);
      parts.push(`${scopedSels.join(', ')} {\n  ${rewrittenBody}\n}`);
    }
    return parts.join('\n\n');
  };

  let compiled = transformBlocks(blocks);
  if (options.minify) {
    compiled = minifyCss(compiled);
  }

  return {
    scopeId,
    scopeAttr,
    scopeSelector,
    css: compiled,
    keyframesMap,
    selectorsRewritten,
    rawBytes,
    compiledBytes: byteLengthOf(compiled),
    diagnostics,
  };
}

export function compileCssModule(
  css: string,
  moduleName = 'styles.module.css',
  options: { minify?: boolean; aboveFoldSelectors?: string[] } = {}
): CssModuleResult {
  const hash = fnv1aHex(`${moduleName}:${css}`);
  const scopeId = `vwf-${hash}`;
  const rawBytes = byteLengthOf(css);
  const { blocks, diagnostics } = parseTopLevelCssBlocks(css);
  const classes: Record<string, string> = {};
  const keyframesMap: Record<string, string> = {};

  for (const block of blocks) {
    if (block.kind === 'atrule' && /^@(?:-webkit-)?keyframes\s+([a-zA-Z0-9_-]+)/i.test(block.prelude)) {
      const m = /^@(?:-webkit-)?keyframes\s+([a-zA-Z0-9_-]+)/i.exec(block.prelude);
      if (m?.[1]) keyframesMap[m[1]] = `${m[1]}_${hash.slice(0, 6)}`;
    }
  }

  const rewriteClassSelector = (sel: string): string => {
    if (/^:global\(([\s\S]+)\)$/.test(sel.trim())) {
      return sel.trim().replace(/^:global\(([\s\S]+)\)$/, '$1').trim();
    }
    return sel.replace(/\.([a-zA-Z_][a-zA-Z0-9_-]*)/g, (_m, clsName: string) => {
      const hashed = `${clsName}__${hash.slice(0, 6)}`;
      classes[clsName] = hashed;
      return `.${hashed}`;
    });
  };

  const renderBlocks = (items: ParsedCssBlock[]): string => {
    const out: string[] = [];
    for (const block of items) {
      if (block.kind === 'atrule') {
        if (!block.body) {
          out.push(block.prelude);
          continue;
        }
        const kfMatch = /^(@(?:-webkit-)?keyframes\s+)([a-zA-Z0-9_-]+)(.*)$/i.exec(block.prelude);
        if (kfMatch) {
          const scopedName = keyframesMap[kfMatch[2]] ?? kfMatch[2];
          out.push(`${kfMatch[1]}${scopedName}${kfMatch[3]} {\n${block.body}\n}`);
          continue;
        }
        if (/^@(?:font-face|property|page)\b/i.test(block.prelude)) {
          out.push(`${block.prelude} {\n  ${block.body}\n}`);
          continue;
        }
        const inner = parseTopLevelCssBlocks(block.body);
        diagnostics.push(...inner.diagnostics);
        out.push(`${block.prelude} {\n${renderBlocks(inner.blocks)}\n}`);
        continue;
      }

      const sels = splitSelectorList(block.prelude).map(rewriteClassSelector);
      const body = rewriteKeyframeReferences(block.body, keyframesMap);
      out.push(`${sels.join(', ')} {\n  ${body}\n}`);
    }
    return out.join('\n\n');
  };

  let compiled = renderBlocks(blocks);
  if (options.minify) {
    compiled = minifyCss(compiled);
  }

  const aboveFold = options.aboveFoldSelectors ?? Object.keys(classes).slice(0, 3).map((c) => `.${classes[c]}`);
  const critical = extractCriticalCss(compiled, aboveFold).css;

  return {
    moduleName,
    scopeId,
    classes,
    css: compiled,
    criticalCss: critical,
    rawBytes,
    compiledBytes: byteLengthOf(compiled),
    diagnostics,
  };
}

export function extractCriticalCss(
  css: string,
  usedSelectors: readonly string[]
): CriticalCssResult {
  const rawBytes = byteLengthOf(css);
  const { blocks } = parseTopLevelCssBlocks(css);
  const needles = usedSelectors.map((s) => s.trim()).filter(Boolean);
  const alwaysKeepRoots = new Set([':root', 'html', 'body', '*']);

  let totalRules = 0;
  let matchedRules = 0;

  const matchesSelector = (prelude: string): boolean => {
    const sels = splitSelectorList(prelude);
    return sels.some((sel) => {
      if (alwaysKeepRoots.has(sel.trim())) return true;
      return needles.some((needle) => sel.includes(needle));
    });
  };

  const kept: string[] = [];
  for (const block of blocks) {
    if (block.kind === 'atrule') {
      if (/^@(?:font-face|property|charset)\b/i.test(block.prelude)) {
        kept.push(block.body ? `${block.prelude} {\n  ${block.body}\n}` : block.prelude);
        continue;
      }
      if (!block.body) continue;
      const inner = parseTopLevelCssBlocks(block.body);
      const innerKept: string[] = [];
      for (const item of inner.blocks) {
        if (item.kind === 'rule') {
          totalRules += 1;
          if (matchesSelector(item.prelude)) {
            matchedRules += 1;
            innerKept.push(`  ${item.prelude} {\n    ${item.body}\n  }`);
          }
        }
      }
      if (innerKept.length > 0) {
        kept.push(`${block.prelude} {\n${innerKept.join('\n')}\n}`);
      }
      continue;
    }

    totalRules += 1;
    if (matchesSelector(block.prelude)) {
      matchedRules += 1;
      kept.push(`${block.prelude} {\n  ${block.body}\n}`);
    }
  }

  const out = kept.join('\n\n');
  const criticalBytes = byteLengthOf(out);
  const savingsPct =
    rawBytes > 0 ? Number((((rawBytes - criticalBytes) / rawBytes) * 100).toFixed(1)) : 0;

  return {
    css: out,
    matchedRules,
    totalRules,
    rawBytes,
    criticalBytes,
    savingsPct,
  };
}

export function orderStyleLayers(layers: readonly OrderedStyleLayer[]): string {
  return [...layers]
    .sort((a, b) => {
      const rankDiff = LAYER_ORDER[a.layer] - LAYER_ORDER[b.layer];
      if (rankDiff !== 0) return rankDiff;
      const prioDiff = (a.priority ?? 0) - (b.priority ?? 0);
      if (prioDiff !== 0) return prioDiff;
      return a.id.localeCompare(b.id);
    })
    .map((entry) => `/* layer:${entry.layer}:${entry.id} */\n${entry.css.trim()}`)
    .join('\n\n');
}

export function inferAssetMimeType(filePath: string): string {
  const idx = filePath.lastIndexOf('.');
  if (idx === -1) return 'application/octet-stream';
  const ext = filePath.slice(idx).toLowerCase();
  return MIME_BY_EXT[ext] ?? 'application/octet-stream';
}

export function buildAssetManifest(
  inputs: readonly AssetInputEntry[],
  options: { basePath?: string; generatedAt?: string } = {}
): AssetManifest {
  const basePathRaw = (options.basePath ?? '/assets').replace(/\/+$/, '');
  const basePath = basePathRaw.startsWith('/') ? basePathRaw : `/${basePathRaw}`;
  const entries: Record<string, AssetManifestEntry> = {};
  let totalBytes = 0;

  for (const input of inputs) {
    const cleanLogical = input.path.replace(/^\/+/, '');
    if (!cleanLogical || cleanLogical.includes('..')) {
      throw new Error(`Invalid asset path "${input.path}": path traversal is disallowed.`);
    }
    const bytes = byteLengthOf(input.content);
    totalBytes += bytes;
    const hash = fnv1aHex(input.content);
    const dotIdx = cleanLogical.lastIndexOf('.');
    const hashedRel =
      dotIdx > 0
        ? `${cleanLogical.slice(0, dotIdx)}.${hash}${cleanLogical.slice(dotIdx)}`
        : `${cleanLogical}.${hash}`;
    const hashedPath = `${basePath}/${hashedRel}`;
    const mimeType = input.mimeType ?? inferAssetMimeType(cleanLogical);

    let preloadAs = input.preloadAs;
    if (!preloadAs && input.preload) {
      if (mimeType.startsWith('text/css')) preloadAs = 'style';
      else if (mimeType.startsWith('application/javascript')) preloadAs = 'script';
      else if (mimeType.startsWith('font/')) preloadAs = 'font';
      else if (mimeType.startsWith('image/')) preloadAs = 'image';
    }

    entries[cleanLogical] = {
      logicalPath: cleanLogical,
      hashedPath,
      hash,
      bytes,
      mimeType,
      cacheControl: 'public, max-age=31536000, immutable',
      ...(preloadAs ? { preloadAs } : {}),
    };
  }

  return {
    version: 1,
    basePath,
    generatedAt: options.generatedAt ?? new Date().toISOString(),
    totalBytes,
    entries,
  };
}

export function resolveAssetUrl(manifest: AssetManifest, logicalPath: string): string {
  const clean = logicalPath.replace(/^\/+/, '');
  return manifest.entries[clean]?.hashedPath ?? `${manifest.basePath}/${clean}`;
}

export function buildResponsiveSrcSet(
  baseImagePath: string,
  widths: readonly number[],
  options: { format?: 'webp' | 'avif' | 'png' | 'jpg'; sizes?: string } = {}
): { srcSet: string; sizes: string } {
  const sortedWidths = [...new Set(widths.filter((w) => Number.isFinite(w) && w > 0))].sort(
    (a, b) => a - b
  );
  const dotIdx = baseImagePath.lastIndexOf('.');
  const stem = dotIdx > 0 ? baseImagePath.slice(0, dotIdx) : baseImagePath;
  const ext = options.format ?? (dotIdx > 0 ? baseImagePath.slice(dotIdx + 1) : 'webp');

  const srcSet = sortedWidths
    .map((w) => `${stem}-${w}w.${ext} ${w}w`)
    .join(', ');
  const sizes =
    options.sizes ??
    (sortedWidths.length > 0 ? `(max-width: 768px) 100vw, ${sortedWidths[sortedWidths.length - 1]}px` : '100vw');

  return { srcSet, sizes };
}

export function renderAssetPreloadTags(manifest: AssetManifest): string {
  return Object.values(manifest.entries)
    .filter((entry) => Boolean(entry.preloadAs))
    .map((entry) => {
      const attrs = [
        `rel="preload"`,
        `href="${escapeAttrValue(entry.hashedPath)}"`,
        `as="${escapeAttrValue(entry.preloadAs ?? 'image')}"`,
        `type="${escapeAttrValue(entry.mimeType)}"`,
      ];
      if (entry.preloadAs === 'font') {
        attrs.push(`crossorigin="anonymous"`);
      }
      return `<link ${attrs.join(' ')} />`;
    })
    .join('\n');
}
