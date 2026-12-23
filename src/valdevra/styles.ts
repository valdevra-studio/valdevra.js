// ---------------------------------------------------------------------------
// Valdevra.js Scoped CSS, CSS Modules & Content-Hashed Asset Infrastructure
// Portable across Browser, Edge Workers, and Node.js (0 node:* imports)
// ---------------------------------------------------------------------------

export type ScopeMode = 'attribute' | 'class';

const hasOwn = Object.prototype.hasOwnProperty;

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

export interface CssModuleOptions {
  minify?: boolean;
  aboveFoldSelectors?: string[];
  camelCaseLocals?: boolean;
}

export interface CssModuleResult {
  moduleName: string;
  scopeId: string;
  classes: Record<string, string>;
  locals: Record<string, string>;
  composedFrom: Record<string, string[]>;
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

export type DesignTokenScale = Record<string, string | number>;

export interface DefineDesignTokensOptions<T extends DesignTokenScale = DesignTokenScale> {
  prefix?: string;
  tokens: T;
  themes?: Record<string, Partial<Record<keyof T & string, string | number>>>;
  prefersDarkTheme?: string;
  minify?: boolean;
}

export interface DesignTokensResult<T extends DesignTokenScale = DesignTokenScale> {
  prefix: string;
  css: string;
  cssVars: Record<keyof T & string, string>;
  varRef: (name: keyof T & string, fallback?: string) => string;
  themes: string[];
}

export interface CssTransformContext {
  scopeId?: string;
  minify?: boolean;
  mode?: ScopeMode;
}

export interface CssTransformPlugin {
  name: string;
  order?: 'pre' | 'post';
  transform: (
    css: string,
    ctx: CssTransformContext
  ) => { css: string; diagnostics?: CssDiagnostic[] } | string;
}

export interface ProcessCssOptions {
  componentName?: string;
  mode?: ScopeMode;
  minify?: boolean;
  vendorPrefix?: boolean;
  plugins?: readonly CssTransformPlugin[];
  layers?: readonly OrderedStyleLayer[];
}

export interface ProcessedCssResult {
  css: string;
  scopeId?: string;
  scopeAttr?: string;
  scopeSelector?: string;
  selectorsRewritten: number;
  pluginsApplied: string[];
  rawBytes: number;
  compiledBytes: number;
  diagnostics: CssDiagnostic[];
}

export interface StyleRegistryEntry {
  id: string;
  css: string;
  layer: StyleLayerKind;
  priority: number;
}

export interface StyleRegistry {
  register(id: string, css: string, options?: { layer?: StyleLayerKind; priority?: number }): boolean;
  has(id: string): boolean;
  ids(): string[];
  size(): number;
  toCss(options?: { minify?: boolean }): string;
  toStyleTag(options?: { nonce?: string; minify?: boolean }): string;
  clear(): void;
}

export interface FontFaceDefinition {
  family: string;
  sources: ReadonlyArray<{ url: string; format?: 'woff2' | 'woff' | 'ttf' | 'opentype' }>;
  weight?: string | number;
  style?: 'normal' | 'italic' | 'oblique';
  display?: 'auto' | 'block' | 'swap' | 'fallback' | 'optional';
  unicodeRange?: string;
}

export interface ResponsivePictureSource {
  format: 'avif' | 'webp' | 'png' | 'jpg';
  widths: readonly number[];
  media?: string;
  sizes?: string;
}

export interface ResponsivePictureOptions {
  src: string;
  alt: string;
  widths: readonly number[];
  sources?: readonly ResponsivePictureSource[];
  sizes?: string;
  width?: number;
  height?: number;
  loading?: 'lazy' | 'eager';
  decoding?: 'async' | 'sync' | 'auto';
  fetchPriority?: 'high' | 'low' | 'auto';
  className?: string;
}

export type AssetPreloadAs = 'style' | 'script' | 'font' | 'image';

export interface AssetInputEntry {
  path: string;
  content: string | Uint8Array;
  mimeType?: string;
  preload?: boolean;
  preloadAs?: AssetPreloadAs;
  fetchPriority?: 'high' | 'low' | 'auto';
  crossOrigin?: 'anonymous' | 'use-credentials';
  integrity?: string;
}

export interface AssetManifestEntry {
  logicalPath: string;
  hashedPath: string;
  hash: string;
  bytes: number;
  mimeType: string;
  cacheControl: string;
  preloadAs?: AssetPreloadAs;
  fetchPriority?: 'high' | 'low' | 'auto';
  crossOrigin?: 'anonymous' | 'use-credentials';
  integrity?: string;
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
  const strs: string[] = [];
  return css
    .replace(
      /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\*[\s\S]*?\*\//g,
      (m) => (m[0] === '/' ? '' : `\u0000${strs.push(m) - 1}\u0000`)
    )
    .replace(/\s+/g, ' ')
    .replace(/\s*([{};,>+~])\s*/g, '$1')
    .replace(/(\s*):\s*/g, (m, before: string, offset: number, src: string) => {
      if (before) {
        const rest = src.slice(offset + m.length);
        const brace = rest.indexOf('{');
        const semi = rest.search(/[;}]/);
        if (brace >= 0 && (semi < 0 || brace < semi) && !/\([^)]*$/.test(src.slice(0, offset))) {
          return ' :';
        }
      }
      return ':';
    })
    .replace(/;}/g, '}')
    .trim()
    .replace(/\u0000(\d+)\u0000/g, (_, idx) => strs[Number(idx)]);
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

function findMatchingParenEnd(text: string, openIdx: number): number {
  let depth = 0;
  let quote: string | null = null;
  for (let i = openIdx; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '\\') {
      i++;
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(') depth++;
    else if (ch === ')') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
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
    const closeIdx = findMatchingParenEnd(trimmed, 5);
    if (closeIdx > 5) {
      const inner = trimmed.slice(6, closeIdx).trim();
      const rest = trimmed.slice(closeIdx + 1);
      return `${inner}${scopeToken}${rest}`;
    }
  }
  if (trimmed.startsWith(':global(')) {
    const closeIdx = findMatchingParenEnd(trimmed, 7);
    if (closeIdx > 7) {
      return `${trimmed.slice(8, closeIdx).trim()}${trimmed.slice(closeIdx + 1)}`;
    }
  }
  if (trimmed.startsWith(':local(')) {
    const closeIdx = findMatchingParenEnd(trimmed, 6);
    if (closeIdx > 6) {
      const inner = trimmed.slice(7, closeIdx).trim();
      const rest = trimmed.slice(closeIdx + 1);
      return attachScopeToSimpleSelector(`${inner}${rest}`, scopeToken);
    }
  }
  if (trimmed.startsWith('::slotted(')) {
    const closeIdx = findMatchingParenEnd(trimmed, 9);
    if (closeIdx > 9) {
      return `${scopeToken} > ${trimmed}`;
    }
  }

  // Insert scope selector before trailing pseudo-classes/elements while respecting CSS backslash escapes (e.g. .md\:flex:hover)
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
    if (ch === '\\') {
      i++;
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
  const keys = Object.keys(keyframesMap);
  if (keys.length === 0) return body;
  const alt = keys
    .sort((a, b) => b.length - a.length)
    .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');
  const idRe = new RegExp(`(?<![\\w-])(?:${alt})(?![\\w-])`, 'g');
  return body.replace(/(?<![a-zA-Z-])(animation(?:-name)?\s*:)([^;]*)/gi, (_m, prefix: string, value: string) => {
    return `${prefix}${value.replace(idRe, (match) =>
      hasOwn.call(keyframesMap, match) ? keyframesMap[match] : match
    )}`;
  });
}

export function createScopeId(seed: string): string {
  return `vwf-${fnv1aHex(seed)}`;
}

function splitRuleBodyMembers(body: string): {
  declarations: string;
  nestedBlocks: ParsedCssBlock[];
  diagnostics: CssDiagnostic[];
} {
  const declParts: string[] = [];
  const nestedBlocks: ParsedCssBlock[] = [];
  const diagnostics: CssDiagnostic[] = [];
  const len = body.length;
  let i = 0;
  let segmentStart = 0;

  while (i < len) {
    const ch = body[i];
    if (ch === '"' || ch === "'") {
      const q = ch;
      i++;
      while (i < len && body[i] !== q) {
        if (body[i] === '\\') i++;
        i++;
      }
      i++;
      continue;
    }
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (ch === ';') {
      const stmt = body.slice(segmentStart, i).trim();
      if (stmt) declParts.push(`${stmt};`);
      i++;
      segmentStart = i;
      continue;
    }
    if (ch === '{') {
      const prelude = body.slice(segmentStart, i).trim();
      let depth = 1;
      const innerStart = i + 1;
      i++;
      while (i < len && depth > 0) {
        const inner = body[i];
        if (inner === '"' || inner === "'") {
          const q = inner;
          i++;
          while (i < len && body[i] !== q) {
            if (body[i] === '\\') i++;
            i++;
          }
        } else if (inner === '\\') {
          i++;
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
          message: `Unclosed nested CSS block near "${prelude.slice(0, 48)}".`,
        });
        break;
      }
      nestedBlocks.push({
        kind: prelude.startsWith('@') ? 'atrule' : 'rule',
        prelude,
        body: body.slice(innerStart, i - 1).trim(),
      });
      segmentStart = i;
      continue;
    }
    i++;
  }

  const tail = body.slice(segmentStart).trim();
  if (tail) {
    declParts.push(tail.endsWith(';') ? tail : `${tail};`);
  }

  return {
    declarations: declParts.join(' ').trim(),
    nestedBlocks,
    diagnostics,
  };
}

function expandNestedSelector(
  parentScoped: string,
  childSelector: string,
  scopeToken: string | null
): string {
  const child = childSelector.trim();
  if (child.includes('&')) {
    // Replace '&' inside child with parentScoped; scope any additional unscoped simple tokens
    const replaced = child.replace(/&/g, parentScoped);
    if (!scopeToken) return replaced;
    // Scope trailing segments after '&' replacement when needed (e.g., '& .title')
    const parts = splitSelectorList(child);
    return parts
      .map((part) => {
        const pTrim = part.trim();
        if (pTrim.startsWith('&') && /^&[:.\[#\w-]/.test(pTrim) && !pTrim.includes(' ')) {
          return pTrim.replace(/&/g, parentScoped);
        }
        const scopedChild = scopeCompoundSelector(pTrim.replace(/&/g, '__VWF_PARENT__'), scopeToken);
        return scopedChild.replace(
          new RegExp(`__VWF_PARENT__(?:${scopeToken.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})?`, 'g'),
          parentScoped
        );
      })
      .join(', ');
  }
  const scopedChild = scopeToken ? scopeCompoundSelector(child, scopeToken) : child;
  return `${parentScoped} ${scopedChild}`.replace(/\s+/g, ' ').trim();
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

  const emitScopedRule = (scopedSelectors: string[], rawBody: string, out: string[]) => {
    const { declarations, nestedBlocks, diagnostics: nestedDiags } = splitRuleBodyMembers(rawBody);
    diagnostics.push(...nestedDiags);
    if (declarations) {
      const rewrittenBody = rewriteKeyframeReferences(declarations, keyframesMap);
      out.push(`${scopedSelectors.join(', ')} {\n  ${rewrittenBody}\n}`);
    }
    for (const nested of nestedBlocks) {
      if (nested.kind === 'atrule') {
        const innerOut: string[] = [];
        emitScopedRule(scopedSelectors, nested.body, innerOut);
        if (innerOut.length > 0) {
          out.push(`${nested.prelude} {\n${innerOut.join('\n\n')}\n}`);
        }
        continue;
      }
      const childSels = splitSelectorList(nested.prelude);
      const expanded: string[] = [];
      for (const parentSel of scopedSelectors) {
        for (const childSel of childSels) {
          selectorsRewritten += 1;
          expanded.push(expandNestedSelector(parentSel, childSel, scopeSelector));
        }
      }
      emitScopedRule(expanded, nested.body, out);
    }
  };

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
          const scopedName = hasOwn.call(keyframesMap, origName) ? keyframesMap[origName] : origName;
          parts.push(`${kfMatch[1]}${scopedName}${kfMatch[3]} {\n${block.body}\n}`);
          continue;
        }
        if (/^@(?:font-face|property|page)\b/i.test(block.prelude)) {
          parts.push(`${block.prelude} {\n  ${block.body}\n}`);
          continue;
        }
        // Conditional / grouping at-rules: @media, @supports, @container, @layer, @scope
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
      emitScopedRule(scopedSels, block.body, parts);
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

function toCamelCaseCssName(name: string): string {
  return name.replace(/-([a-zA-Z0-9])/g, (_m, ch: string) => ch.toUpperCase());
}

function rewriteModuleClassSelector(
  selector: string,
  hashSuffix: string,
  classes: Record<string, string>
): string {
  const trimmed = selector.trim();
  const fullGlobal = /^:global\(([\s\S]+)\)$/.exec(trimmed);
  if (fullGlobal) {
    return fullGlobal[1].trim();
  }

  // Scan character-by-character so dots inside quoted strings or [...] attributes are untouched
  let out = '';
  let i = 0;
  let bracketDepth = 0;
  let quote: string | null = null;
  let inGlobalDepth = 0;

  while (i < selector.length) {
    const ch = selector[i];
    if (quote) {
      out += ch;
      if (ch === '\\' && i + 1 < selector.length) {
        out += selector[++i];
      } else if (ch === quote) {
        quote = null;
      }
      i++;
      continue;
    }
    if (ch === '\\' && i + 1 < selector.length) {
      out += ch + selector[i + 1];
      i += 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      out += ch;
      i++;
      continue;
    }
    if (ch === '[') {
      bracketDepth++;
      out += ch;
      i++;
      continue;
    }
    if (ch === ']') {
      bracketDepth = Math.max(0, bracketDepth - 1);
      out += ch;
      i++;
      continue;
    }
    if (bracketDepth === 0 && selector.startsWith(':global(', i)) {
      const closeIdx = findMatchingParenEnd(selector, i + 7);
      if (closeIdx > i + 7) {
        out += selector.slice(i + 8, closeIdx).trim();
        i = closeIdx + 1;
        continue;
      }
    }
    if (bracketDepth === 0 && selector.startsWith(':local(', i)) {
      const closeIdx = findMatchingParenEnd(selector, i + 6);
      if (closeIdx > i + 6) {
        const inner = selector.slice(i + 7, closeIdx).trim();
        out += rewriteModuleClassSelector(inner, hashSuffix, classes);
        i = closeIdx + 1;
        continue;
      }
    }
    if (bracketDepth === 0 && inGlobalDepth === 0 && ch === '.') {
      const match = /^\.([a-zA-Z_][a-zA-Z0-9_-]*)/.exec(selector.slice(i));
      if (match) {
        const clsName = match[1];
        const hashed = `${clsName}__${hashSuffix}`;
        if (!hasOwn.call(classes, clsName)) {
          classes[clsName] = hashed;
        }
        out += `.${hashed}`;
        i += match[0].length;
        continue;
      }
    }
    out += ch;
    i++;
  }
  return out;
}

export function compileCssModule(
  css: string,
  moduleName = 'styles.module.css',
  options: CssModuleOptions = {}
): CssModuleResult {
  const hash = fnv1aHex(`${moduleName}:${css}`);
  const hashSuffix = hash.slice(0, 6);
  const scopeId = `vwf-${hash}`;
  const rawBytes = byteLengthOf(css);
  const { blocks, diagnostics } = parseTopLevelCssBlocks(css);
  const classes: Record<string, string> = {};
  const composedFrom: Record<string, string[]> = {};
  const pendingComposes: Array<{ targetClass: string; refs: string[] }> = [];
  const keyframesMap: Record<string, string> = {};

  for (const block of blocks) {
    if (block.kind === 'atrule' && /^@(?:-webkit-)?keyframes\s+([a-zA-Z0-9_-]+)/i.test(block.prelude)) {
      const m = /^@(?:-webkit-)?keyframes\s+([a-zA-Z0-9_-]+)/i.exec(block.prelude);
      if (m?.[1]) keyframesMap[m[1]] = `${m[1]}_${hashSuffix}`;
    }
  }

  const extractComposes = (body: string, rewrittenSelectors: string[]): string => {
    const keptLines: string[] = [];
    const primaryClasses = rewrittenSelectors
      .map((s) => /\.([a-zA-Z_][a-zA-Z0-9_-]*)/.exec(s)?.[1])
      .filter((c): c is string => Boolean(c))
      .map((hashed) => hashed.replace(new RegExp(`__${hashSuffix}$`), ''));

    for (const stmt of body.split(';')) {
      const trimmed = stmt.trim();
      if (!trimmed) continue;
      const compMatch = /^composes\s*:\s*([^;]+)$/i.exec(trimmed);
      if (compMatch) {
        const rawSpec = compMatch[1].trim();
        const fromIdx = rawSpec.search(/\s+from\s+/i);
        const classListText = fromIdx >= 0 ? rawSpec.slice(0, fromIdx).trim() : rawSpec;
        const fromSource = fromIdx >= 0 ? rawSpec.slice(fromIdx).replace(/^\s*from\s+/i, '').trim() : undefined;
        const refs = classListText.split(/\s+/).filter(Boolean);
        for (const owner of primaryClasses) {
          const prev = hasOwn.call(composedFrom, owner) ? composedFrom[owner] : [];
          if (fromSource) {
            composedFrom[owner] = [...prev, `${refs.join(' ')} from ${fromSource}`];
          } else {
            composedFrom[owner] = [...prev, ...refs];
            pendingComposes.push({ targetClass: owner, refs });
          }
        }
        continue;
      }
      keptLines.push(trimmed);
    }
    return keptLines.length > 0 ? `${keptLines.join('; ')};` : '';
  };

  const renderBlocks = (items: ParsedCssBlock[], out: string[] = []): string => {
    for (const block of items) {
      if (block.kind === 'atrule') {
        if (!block.body) {
          out.push(block.prelude);
          continue;
        }
        const kfMatch = /^(@(?:-webkit-)?keyframes\s+)([a-zA-Z0-9_-]+)(.*)$/i.exec(block.prelude);
        if (kfMatch) {
          const scopedName = hasOwn.call(keyframesMap, kfMatch[2]) ? keyframesMap[kfMatch[2]] : kfMatch[2];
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

      const emitModuleRule = (parentSels: string[], rawBody: string, targetOut: string[]) => {
        const { declarations, nestedBlocks, diagnostics: nestedDiags } = splitRuleBodyMembers(rawBody);
        diagnostics.push(...nestedDiags);
        const strippedBody = extractComposes(declarations, parentSels);
        if (strippedBody) {
          const body = rewriteKeyframeReferences(strippedBody, keyframesMap);
          targetOut.push(`${parentSels.join(', ')} {\n  ${body}\n}`);
        }
        for (const nested of nestedBlocks) {
          if (nested.kind === 'atrule') {
            const innerOut: string[] = [];
            emitModuleRule(parentSels, nested.body, innerOut);
            if (innerOut.length > 0) targetOut.push(`${nested.prelude} {\n${innerOut.join('\n\n')}\n}`);
            continue;
          }
          const childSels = splitSelectorList(nested.prelude).map((c) =>
            rewriteModuleClassSelector(c, hashSuffix, classes)
          );
          const expanded: string[] = [];
          for (const pSel of parentSels) {
            for (const cSel of childSels) {
              expanded.push(expandNestedSelector(pSel, cSel, null));
            }
          }
          emitModuleRule(expanded, nested.body, targetOut);
        }
      };

      const sels = splitSelectorList(block.prelude).map((s) =>
        rewriteModuleClassSelector(s, hashSuffix, classes)
      );
      emitModuleRule(sels, block.body, out);
    }
    return out.join('\n\n');
  };

  let compiled = renderBlocks(blocks);
  if (options.minify) {
    compiled = minifyCss(compiled);
  }

  // Apply intra-module `composes:` references cleanly
  for (const item of pendingComposes) {
    const ownerBase = hasOwn.call(classes, item.targetClass) ? classes[item.targetClass] : undefined;
    if (!ownerBase) continue;
    const extras = item.refs
      .map((ref) => (hasOwn.call(classes, ref) ? classes[ref] : ref))
      .filter((token) => token && !ownerBase.split(/\s+/).includes(token));
    if (extras.length > 0) {
      classes[item.targetClass] = `${ownerBase} ${extras.join(' ')}`;
    }
  }

  if (options.camelCaseLocals) {
    for (const [k, v] of Object.entries({ ...classes })) {
      const camel = toCamelCaseCssName(k);
      if (camel !== k && !hasOwn.call(classes, camel)) {
        classes[camel] = v;
      }
    }
  }

  const aboveFold =
    options.aboveFoldSelectors ??
    Object.values(classes)
      .slice(0, 3)
      .map((c) => `.${c.split(/\s+/)[0]}`);
  const critical = extractCriticalCss(compiled, aboveFold).css;

  return {
    moduleName,
    scopeId,
    classes,
    locals: { ...classes },
    composedFrom,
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

function normalizeCssVarName(prefix: string, key: string): string {
  const cleanKey = key
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .toLowerCase();
  const cleanPrefix = prefix.replace(/^-+|-+$/g, '').toLowerCase();
  return cleanPrefix ? `--${cleanPrefix}-${cleanKey}` : `--${cleanKey}`;
}

function sanitizeCssDeclValue(raw: unknown, label: string): string {
  const str = String(raw);
  if (/[\r\n;{}]|<\/style/i.test(str)) {
    throw new Error(`Unsafe CSS value for ${label}: contains forbidden delimiter.`);
  }
  return str;
}

function escapeCssStringLiteral(raw: string): string {
  return raw
    .replace(/[\r\n]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/<\/style/gi, '<\\/style');
}

function isSafeAssetScheme(url: string, allowedDataRe: RegExp): boolean {
  const trimmed = url.trim();
  if (
    !trimmed ||
    /[\u0000-\u001f\u007f]/.test(trimmed) ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('/\\') ||
    trimmed.startsWith('\\')
  ) {
    return false;
  }
  if (/^data:/i.test(trimmed)) return allowedDataRe.test(trimmed);
  const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(trimmed);
  if (!schemeMatch) return true;
  const scheme = schemeMatch[1].toLowerCase();
  return scheme === 'http' || scheme === 'https';
}

function stripCssDescriptorDelimiters(raw: string | number): string {
  return String(raw).replace(/[\r\n;{}]/g, '').replace(/<\/style/gi, '<\\/style');
}

export function defineDesignTokens<T extends DesignTokenScale>(
  options: DefineDesignTokensOptions<T>
): DesignTokensResult<T> {
  const prefix = options.prefix ?? 'vwf';
  const cssVars = {} as Record<keyof T & string, string>;
  const rootDecls: string[] = [];

  for (const [rawKey, rawVal] of Object.entries(options.tokens)) {
    const varName = normalizeCssVarName(prefix, rawKey);
    cssVars[rawKey as keyof T & string] = varName;
    rootDecls.push(`  ${varName}: ${sanitizeCssDeclValue(rawVal, varName)};`);
  }

  const blocks: string[] = [`:root {\n${rootDecls.join('\n')}\n}`];
  const themes: string[] = [];

  if (options.themes) {
    for (const [themeName, overrides] of Object.entries(options.themes)) {
      if (!overrides) continue;
      themes.push(themeName);
      const decls: string[] = [];
      for (const [k, v] of Object.entries(overrides)) {
        if (v === undefined) continue;
        const varName = hasOwn.call(cssVars, k)
          ? cssVars[k as keyof T & string]
          : normalizeCssVarName(prefix, k);
        decls.push(`  ${varName}: ${sanitizeCssDeclValue(v, `${themeName}.${varName}`)};`);
      }
      if (decls.length > 0) {
        const safeTheme = escapeCssStringLiteral(themeName);
        const selector = `[data-theme="${safeTheme}"], .theme-${themeName.replace(/[^a-zA-Z0-9_-]/g, '')}`;
        blocks.push(`${selector} {\n${decls.join('\n')}\n}`);
        if (options.prefersDarkTheme && themeName === options.prefersDarkTheme) {
          blocks.push(
            `@media (prefers-color-scheme: dark) {\n  :root:not([data-theme]) {\n${decls.map((d) => `  ${d}`).join('\n')}\n  }\n}`
          );
        }
      }
    }
  }

  const rawCss = blocks.join('\n\n');
  const css = options.minify ? minifyCss(rawCss) : rawCss;

  return {
    prefix,
    css,
    cssVars,
    varRef: (name, fallback) => {
      const varName = hasOwn.call(cssVars, name)
        ? cssVars[name]
        : normalizeCssVarName(prefix, String(name));
      return fallback !== undefined
        ? `var(${varName}, ${sanitizeCssDeclValue(fallback, `${varName} fallback`)})`
        : `var(${varName})`;
    },
    themes,
  };
}

export function defineCssPlugin(plugin: CssTransformPlugin): CssTransformPlugin {
  return plugin;
}

function applyLightweightVendorPrefixes(css: string): string {
  return css
    .replace(/((?<![a-zA-Z-])user-select\s*:\s*[^;{}]+;?)/gi, '-webkit-$1 $1')
    .replace(/((?<![a-zA-Z-])backdrop-filter\s*:\s*[^;{}]+;?)/gi, '-webkit-$1 $1')
    .replace(/((?<![a-zA-Z-])appearance\s*:\s*[^;{}]+;?)/gi, '-webkit-$1 $1');
}

export function processCss(css: string, options: ProcessCssOptions = {}): ProcessedCssResult {
  const rawBytes = byteLengthOf(css);
  const diagnostics: CssDiagnostic[] = [];
  const pluginsApplied: string[] = [];
  const plugins = options.plugins ?? [];
  const prePlugins = plugins.filter((p) => (p.order ?? 'pre') === 'pre');
  const postPlugins = plugins.filter((p) => p.order === 'post');

  let working = css;
  const ctx: CssTransformContext = {
    scopeId: options.componentName ? createScopeId(`${options.componentName}:${css}`) : undefined,
    minify: options.minify,
    mode: options.mode ?? 'attribute',
  };

  for (const plugin of prePlugins) {
    const res = plugin.transform(working, ctx);
    if (typeof res === 'string') {
      working = res;
    } else {
      working = res.css;
      if (res.diagnostics) diagnostics.push(...res.diagnostics);
    }
    pluginsApplied.push(plugin.name);
  }

  let scopeId: string | undefined;
  let scopeAttr: string | undefined;
  let scopeSelector: string | undefined;
  let selectorsRewritten = 0;

  if (options.componentName) {
    const scoped = scopeCss(working, options.componentName, {
      mode: options.mode ?? 'attribute',
      minify: false,
    });
    working = scoped.css;
    scopeId = scoped.scopeId;
    scopeAttr = scoped.scopeAttr;
    scopeSelector = scoped.scopeSelector;
    selectorsRewritten = scoped.selectorsRewritten;
    diagnostics.push(...scoped.diagnostics);
  }

  if (options.layers && options.layers.length > 0) {
    const ordered = orderStyleLayers(options.layers);
    working = working ? `${ordered}\n\n${working}` : ordered;
  }

  if (options.vendorPrefix) {
    working = applyLightweightVendorPrefixes(working);
  }

  for (const plugin of postPlugins) {
    const res = plugin.transform(working, { ...ctx, scopeId });
    if (typeof res === 'string') {
      working = res;
    } else {
      working = res.css;
      if (res.diagnostics) diagnostics.push(...res.diagnostics);
    }
    pluginsApplied.push(plugin.name);
  }

  if (options.minify) {
    working = minifyCss(working);
  }

  return {
    css: working,
    ...(scopeId ? { scopeId } : {}),
    ...(scopeAttr ? { scopeAttr } : {}),
    ...(scopeSelector ? { scopeSelector } : {}),
    selectorsRewritten,
    pluginsApplied,
    rawBytes,
    compiledBytes: byteLengthOf(working),
    diagnostics,
  };
}

export function createStyleRegistry(): StyleRegistry {
  const entries = new Map<string, StyleRegistryEntry>();

  return {
    register(id, css, opts = {}) {
      const cleanId = id.trim();
      if (!cleanId || entries.has(cleanId)) return false;
      entries.set(cleanId, {
        id: cleanId,
        css,
        layer: opts.layer ?? 'component',
        priority: opts.priority ?? 0,
      });
      return true;
    },
    has: (id) => entries.has(id.trim()),
    ids: () => Array.from(entries.keys()),
    size: () => entries.size,
    toCss: (opts = {}) => {
      const ordered = orderStyleLayers(Array.from(entries.values()));
      return opts.minify ? minifyCss(ordered) : ordered;
    },
    toStyleTag: (opts = {}) => {
      const ordered = orderStyleLayers(Array.from(entries.values()));
      const cssText = opts.minify ? minifyCss(ordered) : ordered;
      const safeCss = cssText.replace(/<\/style/gi, '<\\/style');
      const nonceAttr =
        typeof opts.nonce === 'string' &&
        opts.nonce.length > 0 &&
        opts.nonce.length <= 256 &&
        !/[\s\u0000-\u001f\u007f]/.test(opts.nonce)
          ? ` nonce="${escapeAttrValue(opts.nonce)}"`
          : '';
      return `<style data-vwf-styles="1"${nonceAttr}>${safeCss}</style>`;
    },
    clear: () => {
      entries.clear();
    },
  };
}

export function renderFontFaceCss(fonts: readonly FontFaceDefinition[]): string {
  const blocks: string[] = [];
  for (const font of fonts) {
    if (!font.family || font.sources.length === 0) continue;
    const safeSources: string[] = [];
    for (const s of font.sources) {
      if (!isSafeAssetScheme(s.url, /^data:(?:font\/|application\/(?:x-)?font-)/i)) continue;
      const safeUrl = s.url.replace(/["'()\\\r\n]/g, '').replace(/<\/style/gi, '<\\/style');
      if (!safeUrl) continue;
      const safeFmt = s.format ? escapeCssStringLiteral(stripCssDescriptorDelimiters(s.format)) : '';
      safeSources.push(safeFmt ? `url("${safeUrl}") format("${safeFmt}")` : `url("${safeUrl}")`);
    }
    if (safeSources.length === 0) continue;
    const lines = [
      `  font-family: "${escapeCssStringLiteral(font.family)}";`,
      `  src: ${safeSources.join(', ')};`,
      `  font-weight: ${stripCssDescriptorDelimiters(font.weight ?? 400)};`,
      `  font-style: ${stripCssDescriptorDelimiters(font.style ?? 'normal')};`,
      `  font-display: ${stripCssDescriptorDelimiters(font.display ?? 'swap')};`,
    ];
    if (font.unicodeRange) {
      lines.push(`  unicode-range: ${stripCssDescriptorDelimiters(font.unicodeRange)};`);
    }
    blocks.push(`@font-face {\n${lines.join('\n')}\n}`);
  }
  return blocks.join('\n\n');
}

export function renderResponsivePicture(options: ResponsivePictureOptions): string {
  if (!isSafeAssetScheme(options.src, /^data:image\/(?!svg\+xml)/i)) {
    throw new Error(`Unsafe image URL "${options.src}": disallowed scheme.`);
  }
  const fallbackSizes = options.sizes ?? '100vw';
  const sourceTags = (options.sources ?? []).map((srcDef) => {
    const built = buildResponsiveSrcSet(options.src, srcDef.widths, {
      format: srcDef.format,
      sizes: srcDef.sizes ?? fallbackSizes,
    });
    const mime = inferAssetMimeType(`image.${srcDef.format}`);
    const attrs = [
      `type="${escapeAttrValue(mime)}"`,
      `srcset="${escapeAttrValue(built.srcSet)}"`,
      `sizes="${escapeAttrValue(built.sizes)}"`,
    ];
    if (srcDef.media) attrs.push(`media="${escapeAttrValue(srcDef.media)}"`);
    return `  <source ${attrs.join(' ')} />`;
  });

  const imgSrcSet = buildResponsiveSrcSet(options.src, options.widths, { sizes: fallbackSizes });
  const imgAttrs = [
    `src="${escapeAttrValue(options.src)}"`,
    `alt="${escapeAttrValue(options.alt)}"`,
    `srcset="${escapeAttrValue(imgSrcSet.srcSet)}"`,
    `sizes="${escapeAttrValue(imgSrcSet.sizes)}"`,
  ];
  if (options.width !== undefined && Number.isFinite(options.width) && options.width > 0) {
    imgAttrs.push(`width="${Math.floor(options.width)}"`);
  }
  if (options.height !== undefined && Number.isFinite(options.height) && options.height > 0) {
    imgAttrs.push(`height="${Math.floor(options.height)}"`);
  }
  if (options.loading) imgAttrs.push(`loading="${options.loading}"`);
  if (options.decoding) imgAttrs.push(`decoding="${options.decoding}"`);
  if (options.fetchPriority) imgAttrs.push(`fetchpriority="${options.fetchPriority}"`);
  if (options.className) imgAttrs.push(`class="${escapeAttrValue(options.className)}"`);

  return `<picture>\n${sourceTags.join('\n')}${sourceTags.length > 0 ? '\n' : ''}  <img ${imgAttrs.join(' ')} />\n</picture>`;
}

export async function computeSriSha256(content: string | Uint8Array): Promise<string> {
  const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
  const cryptoObj = (globalThis as { crypto?: Crypto }).crypto;
  if (!cryptoObj?.subtle) {
    return `fnv1a-${fnv1aHex(bytes)}`;
  }
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const digest = await cryptoObj.subtle.digest('SHA-256', buffer);
  const outBytes = new Uint8Array(digest);
  let bin = '';
  for (let i = 0; i < outBytes.length; i++) {
    bin += String.fromCharCode(outBytes[i]);
  }
  return `sha256-${btoa(bin)}`;
}

export function buildAssetManifest(
  inputs: readonly AssetInputEntry[],
  options: { basePath?: string; generatedAt?: string } = {}
): AssetManifest {
  const basePathRaw = (options.basePath ?? '/assets').replace(/\/+$/, '');
  const basePath = basePathRaw.startsWith('/') ? basePathRaw : `/${basePathRaw}`;
  if (basePath.startsWith('//') || /[\u0000-\u001f\u007f\\]/.test(basePath)) {
    throw new Error(`Invalid asset basePath "${options.basePath ?? ''}": disallowed scheme or characters.`);
  }
  const entries: Record<string, AssetManifestEntry> = {};
  let totalBytes = 0;

  const isBadAssetPath = (s: string): boolean =>
    /[\u0000-\u001f\u007f\\]/.test(s) || s.split('/').includes('..');

  for (const input of inputs) {
    const cleanLogical = input.path.replace(/^\/+/, '');
    let cur = cleanLogical;
    let bad = !cleanLogical || isBadAssetPath(cleanLogical) || cleanLogical === '__proto__' || cleanLogical === 'constructor' || cleanLogical === 'prototype';
    for (let pass = 0; pass <= 8 && !bad; pass++) {
      let next: string;
      try {
        next = decodeURIComponent(cur);
      } catch {
        bad = true;
        break;
      }
      if (next === cur) break;
      if (pass === 8 || isBadAssetPath(next)) {
        bad = true;
        break;
      }
      cur = next;
    }
    if (bad) {
      throw new Error(`Invalid asset path "${input.path}": path traversal is disallowed.`);
    }
    const bytes = byteLengthOf(input.content);
    totalBytes += bytes;
    const hash = fnv1aHex(input.content);
    const slashIdx = cleanLogical.lastIndexOf('/');
    const dotIdx = cleanLogical.lastIndexOf('.');
    const hasExt = dotIdx > slashIdx + 1;
    const hashedRel = hasExt
      ? `${cleanLogical.slice(0, dotIdx)}.${hash}${cleanLogical.slice(dotIdx)}`
      : `${cleanLogical}.${hash}`;
    const hashedPath = `${basePath === '/' ? '' : basePath}/${hashedRel}`;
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
      ...(input.fetchPriority ? { fetchPriority: input.fetchPriority } : {}),
      ...(input.crossOrigin ? { crossOrigin: input.crossOrigin } : {}),
      ...(input.integrity ? { integrity: input.integrity } : {}),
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

export async function buildAssetManifestAsync(
  inputs: readonly AssetInputEntry[],
  options: { basePath?: string; generatedAt?: string; includeSri?: boolean } = {}
): Promise<AssetManifest> {
  const includeSri = options.includeSri ?? true;
  if (!includeSri) {
    return buildAssetManifest(inputs, options);
  }
  const enriched = await Promise.all(
    inputs.map(async (entry) => ({
      ...entry,
      integrity: entry.integrity ?? (await computeSriSha256(entry.content)),
    }))
  );
  return buildAssetManifest(enriched, options);
}

export function resolveAssetUrl(manifest: AssetManifest, logicalPath: string): string {
  const clean = logicalPath.replace(/^\/+/, '');
  return hasOwn.call(manifest.entries, clean)
    ? manifest.entries[clean].hashedPath
    : `${manifest.basePath === '/' ? '' : manifest.basePath}/${clean}`;
}

export function buildResponsiveSrcSet(
  baseImagePath: string,
  widths: readonly number[],
  options: { format?: 'webp' | 'avif' | 'png' | 'jpg'; sizes?: string } = {}
): { srcSet: string; sizes: string } {
  const sortedWidths = [...new Set(widths.filter((w) => Number.isFinite(w) && w > 0))].sort(
    (a, b) => a - b
  );
  const suffixIdx = baseImagePath.search(/[?#]/);
  const pathOnly = suffixIdx >= 0 ? baseImagePath.slice(0, suffixIdx) : baseImagePath;
  const suffix = suffixIdx >= 0 ? baseImagePath.slice(suffixIdx) : '';
  const slashIdx = pathOnly.lastIndexOf('/');
  const dotIdx = pathOnly.lastIndexOf('.');
  const hasExt = dotIdx > slashIdx + 1;
  const stem = hasExt ? pathOnly.slice(0, dotIdx) : pathOnly;
  const ext = options.format ?? (hasExt ? pathOnly.slice(dotIdx + 1) : 'webp');

  const srcSet = sortedWidths
    .map((w) => `${stem}-${w}w.${ext}${suffix} ${w}w`)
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
      if (entry.preloadAs === 'font' || entry.crossOrigin === 'anonymous') {
        attrs.push(`crossorigin="anonymous"`);
      } else if (entry.crossOrigin) {
        attrs.push(`crossorigin="${escapeAttrValue(entry.crossOrigin)}"`);
      }
      if (entry.fetchPriority) {
        attrs.push(`fetchpriority="${escapeAttrValue(entry.fetchPriority)}"`);
      }
      if (entry.integrity) {
        attrs.push(`integrity="${escapeAttrValue(entry.integrity)}"`);
      }
      return `<link ${attrs.join(' ')} />`;
    })
    .join('\n');
}
