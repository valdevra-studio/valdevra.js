// ---------------------------------------------------------------------------
// Valdevra.js Standalone Compiler & Bundle Pipeline (0 external deps, 0 node:*)
// ---------------------------------------------------------------------------

export type CompilerTarget = 'client' | 'server' | 'edge';

export interface CompilerDiagnostic {
  code: string;
  severity: 'error' | 'warning' | 'info';
  message: string;
  file: string;
  line: number;
  column: number;
}

export interface SourceMapV3 {
  version: 3;
  file: string;
  sourceRoot: string;
  sources: string[];
  sourcesContent: string[];
  names: string[];
  mappings: string;
}

export interface SourceImportInfo {
  specifier: string;
  kind: 'static' | 'dynamic';
  bindings: string[];
  typeOnly: boolean;
  line: number;
  column: number;
}

export interface SourceExportInfo {
  name: string;
  kind: 'function' | 'const' | 'class' | 'default' | 'reexport' | 'type';
  line: number;
  column: number;
}

export interface SourceAnalysis {
  file: string;
  directives: Array<'use server' | 'use client'>;
  imports: SourceImportInfo[];
  exports: SourceExportInfo[];
  components: Array<{ name: string; island: boolean; line: number }>;
  dynamicSplits: string[];
  hasTemplateTags: boolean;
  reactivePrimitives: string[];
  unusedLocalSymbols: string[];
  diagnostics: CompilerDiagnostic[];
}

export interface CompileSourceOptions {
  file: string;
  source: string;
  target?: CompilerTarget;
  minify?: boolean;
  sourceMaps?: boolean;
  hoistStatic?: boolean;
  foldConstants?: boolean;
  inlineSourceMapComment?: boolean;
}

export interface CompileSourceResult {
  file: string;
  target: CompilerTarget;
  code: string;
  sourceMap: SourceMapV3 | null;
  analysis: SourceAnalysis;
  transforms: {
    templatesCompiled: number;
    hoistedNodes: number;
    hoistedIdentifiers: string[];
    strippedServerBlocks: number;
    foldedBranches: number;
    foldedConstants: number;
  };
  metrics: {
    rawBytes: number;
    compiledBytes: number;
    gzipEstimateBytes: number;
    savingsPct: number;
    durationMs: number;
  };
  contentHash: string;
  diagnostics: CompilerDiagnostic[];
}

export interface ProjectModuleInput {
  file: string;
  source: string;
  sideEffects?: boolean;
}

export interface CompiledChunkAsset {
  id: string;
  fileName: string;
  kind: 'entry' | 'async' | 'island' | 'shared';
  hash: string;
  modules: string[];
  imports: string[];
  preload: string[];
  rawBytes: number;
  compiledBytes: number;
  gzipEstimateBytes: number;
  code: string;
  sourceMap: SourceMapV3 | null;
}

export interface ChunkManifest {
  version: 1;
  target: CompilerTarget;
  entry: string;
  entryChunk: string;
  generatedAt: string;
  chunks: Array<Omit<CompiledChunkAsset, 'code' | 'sourceMap'> & { hasSourceMap: boolean }>;
  preloadLinks: string[];
  dceReport: {
    totalModules: number;
    reachableModules: number;
    eliminatedModules: string[];
    deadExports: Array<{ file: string; exportName: string }>;
    rawBytes: number;
    compiledBytes: number;
    gzipEstimateBytes: number;
    savingsBytes: number;
    savingsPct: number;
  };
  circularDependencies: string[][];
  diagnostics: CompilerDiagnostic[];
}

export interface CompileProjectResult {
  manifest: ChunkManifest;
  assets: CompiledChunkAsset[];
  cacheStats: {
    hits: number;
    misses: number;
    entries: number;
  };
  durationMs: number;
}

export interface CompilerCache {
  get(key: string): CompileSourceResult | undefined;
  set(key: string, result: CompileSourceResult): void;
  clear(): void;
  size(): number;
  getStats(): { hits: number; misses: number; entries: number };
}

function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

function encodeUtf8Base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  if (typeof btoa === 'function') {
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triple = (a << 16) | (b << 8) | c;
    out += alphabet[(triple >> 18) & 63];
    out += alphabet[(triple >> 12) & 63];
    out += i + 1 < bytes.length ? alphabet[(triple >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? alphabet[triple & 63] : '=';
  }
  return out;
}

function fnv1aHex(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function offsetToLineCol(source: string, offset: number): { line: number; column: number } {
  let line = 1;
  let lastBreak = -1;
  const bounded = Math.min(Math.max(0, offset), source.length);
  for (let i = 0; i < bounded; i++) {
    if (source.charCodeAt(i) === 10) {
      line += 1;
      lastBreak = i;
    }
  }
  return { line, column: bounded - lastBreak };
}

// ---------------------------------------------------------------------------
// Source Map v3 VLQ Generator
// ---------------------------------------------------------------------------

const VLQ_BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function encodeVlqNumber(num: number): string {
  let vlq = num < 0 ? ((-num) << 1) + 1 : num << 1;
  let encoded = '';
  do {
    let digit = vlq & 31;
    vlq >>>= 5;
    if (vlq > 0) digit |= 32;
    encoded += VLQ_BASE64[digit];
  } while (vlq > 0);
  return encoded;
}

function encodeVlqTuple(values: number[]): string {
  return values.map(encodeVlqNumber).join('');
}

export function buildSourceMapV3(options: {
  file: string;
  source: string;
  compiled: string;
  names?: string[];
}): SourceMapV3 {
  const srcLines = options.source.split('\n');
  const outLines = options.compiled.split('\n');
  const mappingsPerLine: string[] = [];

  let prevSrcLine = 0;
  for (let outIdx = 0; outIdx < outLines.length; outIdx++) {
    const lineText = outLines[outIdx];
    if (!lineText.trim()) {
      mappingsPerLine.push('');
      continue;
    }
    const snippet = lineText.trim().slice(0, 28);
    let matchedSrcLine = Math.min(outIdx, Math.max(0, srcLines.length - 1));
    for (let s = 0; s < srcLines.length; s++) {
      if (srcLines[s].includes(snippet)) {
        matchedSrcLine = s;
        break;
      }
    }
    const deltaSrcLine = matchedSrcLine - prevSrcLine;
    prevSrcLine = matchedSrcLine;
    // [outCol=0, sourceIdx=0, srcLineDelta, srcCol=0]
    mappingsPerLine.push(encodeVlqTuple([0, 0, deltaSrcLine, 0]));
  }

  return {
    version: 3,
    file: options.file,
    sourceRoot: '',
    sources: [options.file],
    sourcesContent: [options.source],
    names: options.names ?? [],
    mappings: mappingsPerLine.join(';'),
  };
}

// ---------------------------------------------------------------------------
// Compiler Cache (Incremental Rebuilds)
// ---------------------------------------------------------------------------

export function createCompilerCache(maxEntries = 256): CompilerCache {
  const store = new Map<string, CompileSourceResult>();
  let hits = 0;
  let misses = 0;

  return {
    get(key: string) {
      const hit = store.get(key);
      if (hit) {
        hits += 1;
        return hit;
      }
      misses += 1;
      return undefined;
    },
    set(key: string, result: CompileSourceResult) {
      if (!store.has(key) && store.size >= maxEntries) {
        const oldest = store.keys().next().value;
        if (oldest !== undefined) store.delete(oldest);
      }
      store.set(key, result);
    },
    clear() {
      store.clear();
      hits = 0;
      misses = 0;
    },
    size() {
      return store.size;
    },
    getStats() {
      return { hits, misses, entries: store.size };
    },
  };
}

// ---------------------------------------------------------------------------
// Source Analysis & Diagnostics
// ---------------------------------------------------------------------------

export function analyzeValdevraSource(file: string, source: string): SourceAnalysis {
  const directives: Array<'use server' | 'use client'> = [];
  const imports: SourceImportInfo[] = [];
  const exports: SourceExportInfo[] = [];
  const components: Array<{ name: string; island: boolean; line: number }> = [];
  const dynamicSplits: string[] = [];
  const diagnostics: CompilerDiagnostic[] = [];

  if (/^\s*['"]use server['"]\s*;?\s*(?:\/\/.*)?$/m.test(source)) directives.push('use server');
  if (/^\s*['"]use client['"]\s*;?\s*(?:\/\/.*)?$/m.test(source)) directives.push('use client');

  if (directives.includes('use server') && directives.includes('use client')) {
    diagnostics.push({
      code: 'VWF_DIRECTIVE_CONFLICT',
      severity: 'error',
      message: 'Module cannot declare both "use server" and "use client" directives.',
      file,
      line: 1,
      column: 1,
    });
  }

  // Static imports
  const staticImportRe =
    /^\s*import\s+(type\s+)?(?:(\*\s+as\s+[A-Za-z_$][\w$]*|\{[^}]*\}|[A-Za-z_$][\w$]*)(?:\s*,\s*(?:\{[^}]*\}|\*\s+as\s+[A-Za-z_$][\w$]*))?\s+from\s+)?['"]([^'"]+)['"]\s*;?/gm;
  for (const m of source.matchAll(staticImportRe)) {
    const pos = offsetToLineCol(source, m.index ?? 0);
    const specifier = m[3];
    const bindingPart = (m[2] ?? '').trim();
    const bindings: string[] = [];
    if (bindingPart.startsWith('{')) {
      for (const piece of bindingPart.slice(1, -1).split(',')) {
        const clean = piece.trim().replace(/^type\s+/, '');
        if (!clean) continue;
        const asSplit = clean.split(/\s+as\s+/);
        bindings.push((asSplit[1] ?? asSplit[0]).trim());
      }
    } else if (bindingPart) {
      bindings.push(bindingPart.replace(/^\*\s+as\s+/, '').trim());
    }
    const typeOnly = Boolean(m[1]);
    imports.push({
      specifier,
      kind: 'static',
      bindings,
      typeOnly,
      line: pos.line,
      column: pos.column,
    });

    if (directives.includes('use client') && specifier.startsWith('node:') && !typeOnly) {
      diagnostics.push({
        code: 'VWF_NODE_BUILTIN_IN_CLIENT',
        severity: 'error',
        message: `Client module imports Node built-in "${specifier}". Strip or move behind a "use server" boundary.`,
        file,
        line: pos.line,
        column: pos.column,
      });
    }
  }

  // Dynamic import() code-split boundaries
  const dynamicImportRe = /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g;
  for (const m of source.matchAll(dynamicImportRe)) {
    const pos = offsetToLineCol(source, m.index ?? 0);
    const specifier = m[1];
    imports.push({
      specifier,
      kind: 'dynamic',
      bindings: [],
      typeOnly: false,
      line: pos.line,
      column: pos.column,
    });
    if (!dynamicSplits.includes(specifier)) {
      dynamicSplits.push(specifier);
    }
  }

  // Exports
  const exportRe =
    /^\s*export\s+(?:(default)\s+|(type|interface)\s+([A-Za-z_$][\w$]*)|(async\s+)?(function|const|let|var|class)\s+([A-Za-z_$][\w$]*))/gm;
  for (const m of source.matchAll(exportRe)) {
    const pos = offsetToLineCol(source, m.index ?? 0);
    if (m[1] === 'default') {
      exports.push({ name: 'default', kind: 'default', line: pos.line, column: pos.column });
    } else if (m[2]) {
      exports.push({ name: m[3], kind: 'type', line: pos.line, column: pos.column });
    } else if (m[5] && m[6]) {
      const kind = m[5] === 'function' ? 'function' : m[5] === 'class' ? 'class' : 'const';
      exports.push({ name: m[6], kind, line: pos.line, column: pos.column });
    }
  }

  // Components
  const compRe = /(?:export\s+)?(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=\s*defineComponent\b/g;
  for (const m of source.matchAll(compRe)) {
    const pos = offsetToLineCol(source, m.index ?? 0);
    const tail = source.slice(m.index ?? 0, (m.index ?? 0) + 600);
    const isIsland = /island\s*:\s*true/.test(tail);
    components.push({ name: m[1], island: isIsland, line: pos.line });
  }

  // Reactive primitives used
  const reactiveSet = new Set<string>();
  for (const prim of ['signal', 'computed', 'effect', 'batch', 'createForm', 'Show', 'For']) {
    if (new RegExp(`\\b${prim}\\s*[(<]`).test(source)) {
      reactiveSet.add(prim);
    }
  }

  // Detect unused non-exported local const/function declarations (lightweight DCE hint)
  const unusedLocalSymbols: string[] = [];
  const localDeclRe = /^(?:function|const)\s+([A-Za-z_$][\w$]*)\b/gm;
  for (const m of source.matchAll(localDeclRe)) {
    const sym = m[1];
    const refs = source.match(new RegExp(`\\b${sym}\\b`, 'g')) ?? [];
    if (refs.length <= 1) {
      unusedLocalSymbols.push(sym);
      const pos = offsetToLineCol(source, m.index ?? 0);
      diagnostics.push({
        code: 'VWF_UNUSED_LOCAL',
        severity: 'info',
        message: `Local symbol "${sym}" appears unreferenced and is eligible for dead-code elimination.`,
        file,
        line: pos.line,
        column: pos.column,
      });
    }
  }

  return {
    file,
    directives,
    imports,
    exports,
    components,
    dynamicSplits,
    hasTemplateTags: /<vwf-template\b[^>]*>[\s\S]*?<\/vwf-template>/i.test(source),
    reactivePrimitives: Array.from(reactiveSet),
    unusedLocalSymbols,
    diagnostics,
  };
}

// ---------------------------------------------------------------------------
// Template (<vwf-template>) & Static Hoisting Compiler Passes
// ---------------------------------------------------------------------------

interface ParsedTemplateNode {
  kind: 'element' | 'text' | 'expr';
  tag?: string;
  attrs?: Record<string, { value: string; dynamic: boolean }>;
  children?: ParsedTemplateNode[];
  value?: string;
}

function parseTemplateMarkup(markup: string): ParsedTemplateNode[] {
  const VOID_TAGS = new Set(['br', 'hr', 'img', 'input', 'meta', 'link']);
  let cursor = 0;

  function parseChildren(stopTag?: string): ParsedTemplateNode[] {
    const nodes: ParsedTemplateNode[] = [];
    while (cursor < markup.length) {
      if (stopTag && markup.slice(cursor).toLowerCase().startsWith(`</${stopTag.toLowerCase()}>`)) {
        const closeIdx = markup.indexOf('>', cursor);
        cursor = closeIdx >= 0 ? closeIdx + 1 : markup.length;
        break;
      }

      if (markup[cursor] === '<') {
        if (markup.slice(cursor, cursor + 2) === '</') {
          const closeIdx = markup.indexOf('>', cursor);
          cursor = closeIdx >= 0 ? closeIdx + 1 : markup.length;
          break;
        }
        const tagMatch = markup.slice(cursor).match(/^<([a-zA-Z][\w:-]*)/);
        if (!tagMatch) {
          nodes.push({ kind: 'text', value: markup[cursor] });
          cursor += 1;
          continue;
        }
        const tag = tagMatch[1];
        cursor += tagMatch[0].length;
        const attrs: Record<string, { value: string; dynamic: boolean }> = {};

        while (cursor < markup.length) {
          while (cursor < markup.length && /\s/.test(markup[cursor])) cursor++;
          if (markup.slice(cursor, cursor + 2) === '/>') {
            cursor += 2;
            nodes.push({ kind: 'element', tag, attrs, children: [] });
            break;
          }
          if (markup[cursor] === '>') {
            cursor += 1;
            const children = VOID_TAGS.has(tag.toLowerCase()) ? [] : parseChildren(tag);
            nodes.push({ kind: 'element', tag, attrs, children });
            break;
          }

          const attrMatch = markup.slice(cursor).match(/^([a-zA-Z_:][\w:.-]*)/);
          if (!attrMatch) {
            cursor += 1;
            continue;
          }
          const attrName = attrMatch[1];
          cursor += attrName.length;
          while (cursor < markup.length && /\s/.test(markup[cursor])) cursor++;
          if (markup[cursor] !== '=') {
            attrs[attrName] = { value: 'true', dynamic: false };
            continue;
          }
          cursor += 1;
          while (cursor < markup.length && /\s/.test(markup[cursor])) cursor++;

          const quote = markup[cursor];
          if (quote === '"' || quote === "'") {
            cursor += 1;
            const end = markup.indexOf(quote, cursor);
            const rawVal = end >= 0 ? markup.slice(cursor, end) : markup.slice(cursor);
            cursor = end >= 0 ? end + 1 : markup.length;
            attrs[attrName] = { value: rawVal, dynamic: false };
          } else if (markup[cursor] === '{') {
            cursor += 1;
            let depth = 1;
            const startExpr = cursor;
            while (cursor < markup.length && depth > 0) {
              if (markup[cursor] === '{') depth++;
              else if (markup[cursor] === '}') depth--;
              if (depth > 0) cursor++;
            }
            const expr = markup.slice(startExpr, cursor).trim();
            if (markup[cursor] === '}') cursor++;
            attrs[attrName] = { value: expr, dynamic: true };
          }
        }
        continue;
      }

      if (markup[cursor] === '{') {
        cursor += 1;
        let depth = 1;
        const startExpr = cursor;
        while (cursor < markup.length && depth > 0) {
          if (markup[cursor] === '{') depth++;
          else if (markup[cursor] === '}') depth--;
          if (depth > 0) cursor++;
        }
        const expr = markup.slice(startExpr, cursor).trim();
        if (markup[cursor] === '}') cursor++;
        if (expr) {
          nodes.push({ kind: 'expr', value: expr });
        }
        continue;
      }

      const nextSpecial = (() => {
        const nextLt = markup.indexOf('<', cursor);
        const nextBrace = markup.indexOf('{', cursor);
        if (nextLt === -1) return nextBrace;
        if (nextBrace === -1) return nextLt;
        return Math.min(nextLt, nextBrace);
      })();
      const rawText = nextSpecial === -1 ? markup.slice(cursor) : markup.slice(cursor, nextSpecial);
      cursor = nextSpecial === -1 ? markup.length : nextSpecial;
      const collapsed = rawText.replace(/\s+/g, ' ');
      if (collapsed.trim()) {
        nodes.push({ kind: 'text', value: collapsed.trim() });
      }
    }
    return nodes;
  }

  return parseChildren();
}

function templateNodesToHCode(nodes: ParsedTemplateNode[]): string {
  const renderOne = (node: ParsedTemplateNode): string => {
    if (node.kind === 'text') {
      return JSON.stringify(node.value ?? '');
    }
    if (node.kind === 'expr') {
      return `() => (${node.value ?? 'null'})`;
    }
    const tag = node.tag ?? 'div';
    const entries = Object.entries(node.attrs ?? {});
    const propStr =
      entries.length === 0
        ? 'null'
        : `{ ${entries
            .map(([k, info]) => {
              const safeKey = /^[a-zA-Z_$][\w$]*$/.test(k) ? k : JSON.stringify(k);
              if (!info.dynamic) {
                return `${safeKey}: ${info.value === 'true' ? 'true' : JSON.stringify(info.value)}`;
              }
              if (k.startsWith('on')) {
                return `${safeKey}: ${info.value}`;
              }
              return `${safeKey}: () => (${info.value})`;
            })
            .join(', ')} }`;
    const childCode = (node.children ?? []).map(renderOne);
    if (childCode.length === 0) {
      return `h(${JSON.stringify(tag)}, ${propStr})`;
    }
    return `h(${JSON.stringify(tag)}, ${propStr}, ${childCode.join(', ')})`;
  };

  if (nodes.length === 0) return 'null';
  if (nodes.length === 1) return renderOne(nodes[0]);
  return `[${nodes.map(renderOne).join(', ')}]`;
}

function findBalancedEnd(source: string, openParenIdx: number): number {
  let depth = 0;
  let inStr: string | null = null;
  for (let i = openParenIdx; i < source.length; i++) {
    const ch = source[i];
    const prev = i > 0 ? source[i - 1] : '';
    if (inStr) {
      if (ch === inStr && prev !== '\\') inStr = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      inStr = ch;
      continue;
    }
    if (ch === '(') depth++;
    else if (ch === ')') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function isStaticHInvocation(callExpr: string): boolean {
  if (!/^h\(\s*['"][a-zA-Z][\w:-]*['"]/.test(callExpr)) return false;
  if (/=>|\b(?:props|ctx|signal|computed|effect|form|onClick|onInput|onChange|onSubmit)\b/.test(callExpr)) {
    return false;
  }
  if (/\$\{/.test(callExpr)) return false;
  return true;
}

function hoistStaticCalls(source: string): {
  code: string;
  hoistedDeclarations: string[];
  hoistedIdentifiers: string[];
} {
  const declarations: string[] = [];
  const identifiers: string[] = [];
  let cursor = 0;
  let out = '';

  const hCallPattern = /\bh\(/g;
  while (cursor < source.length) {
    hCallPattern.lastIndex = cursor;
    const match = hCallPattern.exec(source);
    if (!match) {
      out += source.slice(cursor);
      break;
    }
    const startIdx = match.index;
    const openParenIdx = startIdx + 1;
    const endIdx = findBalancedEnd(source, openParenIdx);
    if (endIdx < 0) {
      out += source.slice(cursor);
      break;
    }

    // Do not hoist already hoisted top-level declarations or import specs
    const lineStart = source.lastIndexOf('\n', startIdx) + 1;
    const linePrefix = source.slice(lineStart, startIdx);
    if (linePrefix.includes('/*#__PURE__*/') || /^\s*(?:export\s+)?const\s+_vwf_hoist_/.test(linePrefix)) {
      out += source.slice(cursor, endIdx + 1);
      cursor = endIdx + 1;
      continue;
    }

    const fullCall = source.slice(startIdx, endIdx + 1);
    if (isStaticHInvocation(fullCall)) {
      const hoistName = `_vwf_hoist_${declarations.length}`;
      declarations.push(`const ${hoistName} = /*#__PURE__*/ ${fullCall};`);
      identifiers.push(hoistName);
      out += source.slice(cursor, startIdx) + hoistName;
      cursor = endIdx + 1;
    } else {
      out += source.slice(cursor, startIdx + 2);
      cursor = startIdx + 2;
    }
  }

  if (declarations.length === 0) {
    return { code: source, hoistedDeclarations: [], hoistedIdentifiers: [] };
  }

  // Insert hoisted declarations right after the last top-level import or directive
  const importOrDirectiveRe = /^(?:import\s[\s\S]*?;|['"]use (?:server|client)['"]\s*;?)/gm;
  let insertAt = 0;
  for (const m of out.matchAll(importOrDirectiveRe)) {
    insertAt = Math.max(insertAt, (m.index ?? 0) + m[0].length);
  }
  const hoistBanner = `\n${declarations.join('\n')}\n`;
  const finalCode =
    insertAt > 0
      ? `${out.slice(0, insertAt)}\n${hoistBanner}${out.slice(insertAt)}`
      : `${hoistBanner}${out}`;

  return {
    code: finalCode,
    hoistedDeclarations: declarations,
    hoistedIdentifiers: identifiers,
  };
}

function foldTargetAndConstants(
  source: string,
  target: CompilerTarget,
  foldConsts: boolean
): { code: string; foldedBranches: number; foldedConstants: number } {
  let code = source;
  let foldedBranches = 0;
  let foldedConstants = 0;

  // Target env flags
  const isSsrTarget = target !== 'client';
  const branchReplacements: Array<[RegExp, string]> = [
    [/\bimport\.meta\.env\.SSR\b/g, String(isSsrTarget)],
    [/\btypeof\s+window\s*===\s*['"]undefined['"]/g, String(isSsrTarget)],
    [/\btypeof\s+window\s*!==\s*['"]undefined['"]/g, String(!isSsrTarget)],
  ];

  for (const [pattern, replacement] of branchReplacements) {
    code = code.replace(pattern, () => {
      foldedBranches += 1;
      return replacement;
    });
  }

  // Fold trivial constant if (true/false) { ... } else { ... }
  const constIfElseRe =
    /if\s*\(\s*(true|false)\s*\)\s*\{([^{}]*)\}\s*else\s*\{([^{}]*)\}/g;
  code = code.replace(constIfElseRe, (_m, cond: string, ifBody: string, elseBody: string) => {
    foldedBranches += 1;
    return cond === 'true' ? ifBody.trim() : elseBody.trim();
  });

  const constIfOnlyRe = /if\s*\(\s*false\s*\)\s*\{([^{}]*)\}/g;
  code = code.replace(constIfOnlyRe, () => {
    foldedBranches += 1;
    return '/* dead branch eliminated by @valdevra/compiler */';
  });

  if (foldConsts) {
    // Simple arithmetic constants in expressions: e.g., = 1000 * 60 or (10 + 20)
    code = code.replace(
      /([=:(,]\s*)(\d+)\s*([+*]|-)\s*(\d+)(\s*[;),])/g,
      (full, pre: string, aStr: string, op: string, bStr: string, post: string) => {
        const a = Number(aStr);
        const b = Number(bStr);
        const val = op === '+' ? a + b : op === '-' ? a - b : a * b;
        if (!Number.isFinite(val)) return full;
        foldedConstants += 1;
        return `${pre}${val}${post}`;
      }
    );
  }

  return { code, foldedBranches, foldedConstants };
}

function stripServerActionsForClient(
  source: string,
  analysis: SourceAnalysis
): { code: string; strippedCount: number } {
  let code = source;
  let strippedCount = 0;

  if (analysis.directives.includes('use server')) {
    const fnHeadRe = /export\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/g;
    const stubs: string[] = [];
    for (const m of source.matchAll(fnHeadRe)) {
      const openIdx = (m.index ?? 0) + m[0].length - 1;
      const closeIdx = findBalancedEnd(source, openIdx);
      if (closeIdx < 0) continue;
      strippedCount += 1;
      stubs.push(
        `export async function ${m[1]}(payload) { return { __vwfServerAction: ${JSON.stringify(m[1])}, payload }; }`
      );
    }
    if (stubs.length > 0) {
      return {
        code: `// Client RPC stubs generated by @valdevra/compiler (stripped server-only code)\n${stubs.join('\n')}\n`,
        strippedCount,
      };
    }
  }

  // Strip node:* imports from client bundles
  code = code.replace(/^\s*import\s+[^;]*from\s+['"]node:[^'"]+['"]\s*;?\n?/gm, () => {
    strippedCount += 1;
    return '';
  });

  // Replace defineServerAction({ ... handler: ... }) handler body in client output
  code = code.replace(
    /\bdefineServerAction\(\s*\{[\s\S]*?\bid\s*:\s*['"]([^'"]+)['"][\s\S]*?\}\s*\)/g,
    (_m, actionId: string) => {
      strippedCount += 1;
      return `/*#__PURE__*/ ({ id: ${JSON.stringify(actionId)}, __vwfClientRpcStub: true })`;
    }
  );

  return { code, strippedCount };
}

function compactJavaScript(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (match) => (match.includes('#__PURE__') ? match : ''))
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

export function compileValdevraSource(options: CompileSourceOptions): CompileSourceResult {
  const started = performance.now();
  const target: CompilerTarget = options.target ?? 'client';
  const analysis = analyzeValdevraSource(options.file, options.source);
  const diagnostics: CompilerDiagnostic[] = [...analysis.diagnostics];

  let code = options.source;
  let templatesCompiled = 0;

  // Pass 1: Compile <vwf-template>...</vwf-template> markup to native h() trees
  code = code.replace(
    /<vwf-template\b[^>]*>([\s\S]*?)<\/vwf-template>/gi,
    (_full, inner: string) => {
      templatesCompiled += 1;
      const nodes = parseTemplateMarkup(inner);
      return templateNodesToHCode(nodes);
    }
  );

  // Pass 2: Server/Client boundary stripping for client targets
  let strippedServerBlocks = 0;
  if (target === 'client') {
    const stripped = stripServerActionsForClient(code, analysis);
    code = stripped.code;
    strippedServerBlocks = stripped.strippedCount;
  }

  // Pass 3: Target branch elimination & constant folding
  const folded = foldTargetAndConstants(code, target, options.foldConstants !== false);
  code = folded.code;

  // Pass 4: Static vnode hoisting
  let hoistedNodes = 0;
  let hoistedIdentifiers: string[] = [];
  if (options.hoistStatic !== false) {
    const hoisted = hoistStaticCalls(code);
    code = hoisted.code;
    hoistedNodes = hoisted.hoistedDeclarations.length;
    hoistedIdentifiers = hoisted.hoistedIdentifiers;
  }

  // Pass 5: Minify / compact when requested
  if (options.minify) {
    code = compactJavaScript(code);
  }

  const contentHash = fnv1aHex(`${target}:${options.file}:${code}`);
  const emitMap = options.sourceMaps !== false;
  const sourceMap = emitMap
    ? buildSourceMapV3({
        file: options.file,
        source: options.source,
        compiled: code,
        names: [
          ...analysis.components.map((c) => c.name),
          ...analysis.exports.map((e) => e.name),
          ...hoistedIdentifiers,
        ],
      })
    : null;

  if (options.inlineSourceMapComment && sourceMap) {
    const jsonMap = JSON.stringify(sourceMap);
    const b64 = encodeUtf8Base64(jsonMap);
    code = `${code}\n//# sourceMappingURL=data:application/json;base64,${b64}`;
  }

  const rawBytes = utf8Bytes(options.source);
  const compiledBytes = utf8Bytes(code);
  const gzipEstimateBytes = Math.max(24, Math.round(compiledBytes * 0.42));
  const savingsPct =
    rawBytes > 0 ? Number((((rawBytes - compiledBytes) / rawBytes) * 100).toFixed(1)) : 0;

  return {
    file: options.file,
    target,
    code,
    sourceMap,
    analysis,
    transforms: {
      templatesCompiled,
      hoistedNodes,
      hoistedIdentifiers,
      strippedServerBlocks,
      foldedBranches: folded.foldedBranches,
      foldedConstants: folded.foldedConstants,
    },
    metrics: {
      rawBytes,
      compiledBytes,
      gzipEstimateBytes,
      savingsPct,
      durationMs: Number((performance.now() - started).toFixed(2)),
    },
    contentHash,
    diagnostics,
  };
}

// ---------------------------------------------------------------------------
// Multi-Module Project Compiler, Cycle Graph & Chunk Manifest Builder
// ---------------------------------------------------------------------------

function normalizeModuleSpecifier(fromFile: string, specifier: string): string {
  if (!specifier.startsWith('.')) return specifier;
  const parts = fromFile.split('/');
  parts.pop();
  for (const seg of specifier.split('/')) {
    if (seg === '.' || !seg) continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  return parts.join('/');
}

function resolveModulePath(
  fromFile: string,
  specifier: string,
  byFile: Map<string, ProjectModuleInput>
): string | null {
  if (byFile.has(specifier)) return specifier;
  const joined = normalizeModuleSpecifier(fromFile, specifier);
  const candidates = [
    joined,
    `${joined}.ts`,
    `${joined}.tsx`,
    `${joined}.js`,
    `${joined}.mts`,
    `${joined}/index.ts`,
    `${joined}/index.tsx`,
  ];
  for (const c of candidates) {
    if (byFile.has(c)) return c;
  }
  return null;
}

export function detectCircularModuleDependencies(
  edges: Map<string, string[]>
): string[][] {
  const cycles: string[][] = [];
  const state = new Map<string, 'visiting' | 'visited'>();
  const stack: string[] = [];

  function dfs(node: string): void {
    state.set(node, 'visiting');
    stack.push(node);
    for (const next of edges.get(node) ?? []) {
      const nextState = state.get(next);
      if (nextState === 'visiting') {
        const startIdx = stack.indexOf(next);
        if (startIdx >= 0) {
          cycles.push([...stack.slice(startIdx), next]);
        }
      } else if (!nextState) {
        dfs(next);
      }
    }
    stack.pop();
    state.set(node, 'visited');
  }

  for (const node of edges.keys()) {
    if (!state.has(node)) dfs(node);
  }
  return cycles;
}

export function compileValdevraProject(options: {
  entry: string;
  modules: ProjectModuleInput[];
  target?: CompilerTarget;
  minify?: boolean;
  sourceMaps?: boolean;
  cache?: CompilerCache;
}): CompileProjectResult {
  const start = performance.now();
  const target: CompilerTarget = options.target ?? 'client';
  const cache = options.cache ?? createCompilerCache();
  const byFile = new Map(options.modules.map((m) => [m.file, m]));

  const compiledByFile = new Map<string, CompileSourceResult>();
  const staticEdges = new Map<string, string[]>();
  const dynamicEdges = new Map<string, string[]>();
  const allDiagnostics: CompilerDiagnostic[] = [];

  for (const mod of options.modules) {
    const cacheKey = `${target}:${options.minify ? 'min' : 'dev'}:${options.sourceMaps !== false ? 'map' : 'nomap'}:${mod.file}:${fnv1aHex(mod.source)}`;
    let compiled = cache.get(cacheKey);
    if (!compiled) {
      compiled = compileValdevraSource({
        file: mod.file,
        source: mod.source,
        target,
        minify: options.minify,
        sourceMaps: options.sourceMaps,
      });
      cache.set(cacheKey, compiled);
    }
    compiledByFile.set(mod.file, compiled);
    allDiagnostics.push(...compiled.diagnostics);

    const sEdges: string[] = [];
    const dEdges: string[] = [];
    for (const imp of compiled.analysis.imports) {
      if (imp.typeOnly) continue;
      const resolved = resolveModulePath(mod.file, imp.specifier, byFile);
      if (!resolved) continue;
      if (imp.kind === 'dynamic') dEdges.push(resolved);
      else sEdges.push(resolved);
    }
    staticEdges.set(mod.file, sEdges);
    dynamicEdges.set(mod.file, dEdges);
  }

  // Circular dependency diagnostics
  const cycles = detectCircularModuleDependencies(staticEdges);
  for (const cycle of cycles) {
    allDiagnostics.push({
      code: 'VWF_CIRCULAR_IMPORT',
      severity: 'warning',
      message: `Circular import detected: ${cycle.join(' -> ')}`,
      file: cycle[0],
      line: 1,
      column: 1,
    });
  }

  // Reachability walk across static & dynamic edges
  const staticReachable = new Set<string>();
  const asyncRoots = new Set<string>();

  const walkStatic = (file: string) => {
    if (staticReachable.has(file)) return;
    staticReachable.add(file);
    for (const dep of staticEdges.get(file) ?? []) {
      walkStatic(dep);
    }
    for (const dyn of dynamicEdges.get(file) ?? []) {
      asyncRoots.add(dyn);
    }
  };

  if (byFile.has(options.entry)) {
    walkStatic(options.entry);
  }
  for (const mod of options.modules) {
    if (mod.sideEffects && !staticReachable.has(mod.file)) {
      walkStatic(mod.file);
    }
  }

  // Expand async roots into dynamic split subgraphs
  const allReachable = new Set<string>(staticReachable);
  const asyncSubgraphs = new Map<string, string[]>();
  for (const asyncRoot of asyncRoots) {
    const group: string[] = [];
    const queue = [asyncRoot];
    const visitedLocal = new Set<string>();
    while (queue.length > 0) {
      const f = queue.shift()!;
      if (visitedLocal.has(f)) continue;
      visitedLocal.add(f);
      allReachable.add(f);
      if (!staticReachable.has(f)) group.push(f);
      for (const dep of staticEdges.get(f) ?? []) {
        if (!visitedLocal.has(dep)) queue.push(dep);
      }
      for (const dyn of dynamicEdges.get(f) ?? []) {
        if (!asyncRoots.has(dyn)) {
          asyncRoots.add(dyn);
        }
      }
    }
    if (group.length > 0) {
      asyncSubgraphs.set(asyncRoot, group);
    }
  }

  // Check exported symbol usage across reachable modules for dead export report
  const deadExports: Array<{ file: string; exportName: string }> = [];
  const usedBindingsByTarget = new Map<string, Set<string>>();
  for (const modFile of allReachable) {
    const comp = compiledByFile.get(modFile);
    if (!comp) continue;
    for (const imp of comp.analysis.imports) {
      const resolved = resolveModulePath(modFile, imp.specifier, byFile);
      if (!resolved) continue;
      let set = usedBindingsByTarget.get(resolved);
      if (!set) {
        set = new Set<string>();
        usedBindingsByTarget.set(resolved, set);
      }
      for (const b of imp.bindings) set.add(b);
    }
  }

  for (const modFile of allReachable) {
    if (modFile === options.entry) continue;
    const comp = compiledByFile.get(modFile);
    if (!comp) continue;
    const used = usedBindingsByTarget.get(modFile) ?? new Set<string>();
    for (const exp of comp.analysis.exports) {
      if (exp.kind === 'type' || exp.name === 'default') continue;
      if (!used.has(exp.name)) {
        deadExports.push({ file: modFile, exportName: exp.name });
      }
    }
  }

  // Assemble deterministic ChunkAssets
  const assets: CompiledChunkAsset[] = [];

  const makeAsset = (
    id: string,
    kind: CompiledChunkAsset['kind'],
    moduleList: string[],
    preload: string[] = []
  ): CompiledChunkAsset => {
    const ordered = [...moduleList];
    const combinedCode = ordered
      .map((f) => `/* module:${f} */\n${compiledByFile.get(f)?.code ?? ''}`)
      .join('\n');
    const hash = fnv1aHex(combinedCode);
    const cleanId = id.replace(/[^a-zA-Z0-9_-]/g, '-').replace(/^-+|-+$/g, '') || 'chunk';
    const rawBytes = ordered.reduce((sum, f) => sum + (compiledByFile.get(f)?.metrics.rawBytes ?? 0), 0);
    const compiledBytes = utf8Bytes(combinedCode);
    const gzipEstimateBytes = Math.max(24, Math.round(compiledBytes * 0.42));
    const depChunks = new Set<string>();
    for (const f of ordered) {
      for (const d of dynamicEdges.get(f) ?? []) {
        if (asyncSubgraphs.has(d)) {
          depChunks.add(d);
        }
      }
    }

    const firstComp = compiledByFile.get(ordered[0] ?? options.entry);
    const chunkMap =
      options.sourceMaps !== false
        ? buildSourceMapV3({
            file: `chunks/${cleanId}.${hash}.js`,
            source: ordered.map((f) => byFile.get(f)?.source ?? '').join('\n'),
            compiled: combinedCode,
            names: firstComp?.sourceMap?.names ?? [],
          })
        : null;

    return {
      id: cleanId,
      fileName: `chunks/${cleanId}.${hash}.js`,
      kind,
      hash,
      modules: ordered,
      imports: Array.from(depChunks),
      preload,
      rawBytes,
      compiledBytes,
      gzipEstimateBytes,
      code: combinedCode,
      sourceMap: chunkMap,
    };
  };

  // Async/island chunks first so entry can preload its async island dependencies
  const islandOrAsyncChunks: CompiledChunkAsset[] = [];
  for (const [asyncRoot, mods] of asyncSubgraphs.entries()) {
    const rootComp = compiledByFile.get(asyncRoot);
    const isIsland = (rootComp?.analysis.components.some((c) => c.island)) ?? false;
    const baseName = asyncRoot.split('/').pop()?.replace(/\.[^.]+$/, '') ?? 'async';
    islandOrAsyncChunks.push(
      makeAsset(baseName, isIsland ? 'island' : 'async', mods)
    );
  }

  const entryModules = Array.from(staticReachable);
  const entryPreload = islandOrAsyncChunks.map((c) => `/${c.fileName}`);
  const entryAsset = makeAsset('main', 'entry', entryModules, entryPreload);
  assets.push(entryAsset, ...islandOrAsyncChunks);

  const eliminatedModules = options.modules
    .filter((m) => !allReachable.has(m.file))
    .map((m) => m.file);

  const totalRawBytes = options.modules.reduce((s, m) => s + utf8Bytes(m.source), 0);
  const activeCompiledBytes = assets.reduce((s, c) => s + c.compiledBytes, 0);
  const activeGzipBytes = assets.reduce((s, c) => s + c.gzipEstimateBytes, 0);
  const savingsBytes = Math.max(0, totalRawBytes - activeCompiledBytes);
  const savingsPct =
    totalRawBytes > 0 ? Number(((savingsBytes / totalRawBytes) * 100).toFixed(1)) : 0;

  const preloadLinks = entryPreload.map(
    (href) => `<link rel="modulepreload" href="${href}" />`
  );

  return {
    manifest: {
      version: 1,
      target,
      entry: options.entry,
      entryChunk: entryAsset.fileName,
      generatedAt: new Date().toISOString(),
      chunks: assets.map(({ code: _code, sourceMap, ...meta }) => ({
        ...meta,
        hasSourceMap: sourceMap !== null,
      })),
      preloadLinks,
      dceReport: {
        totalModules: options.modules.length,
        reachableModules: allReachable.size,
        eliminatedModules,
        deadExports,
        rawBytes: totalRawBytes,
        compiledBytes: activeCompiledBytes,
        gzipEstimateBytes: activeGzipBytes,
        savingsBytes,
        savingsPct,
      },
      circularDependencies: cycles,
      diagnostics: allDiagnostics,
    },
    assets,
    cacheStats: cache.getStats(),
    durationMs: Number((performance.now() - start).toFixed(2)),
  };
}

// ---------------------------------------------------------------------------
// Incremental Compiler Session & Live Reload Client Helpers (0 node:*)
// ---------------------------------------------------------------------------

export interface IncrementalCompilerOptions {
  entry: string;
  modules?: ProjectModuleInput[];
  target?: CompilerTarget;
  minify?: boolean;
  sourceMaps?: boolean;
  cache?: CompilerCache;
  maxCacheEntries?: number;
}

export interface IncrementalCompileUpdate {
  revision: number;
  kind: 'initial' | 'js-update' | 'css-update' | 'full-reload' | 'error';
  changedFiles: string[];
  removedFiles: string[];
  errorCount: number;
  warningCount: number;
  diagnostics: CompilerDiagnostic[];
  manifest: ChunkManifest;
  assets: CompiledChunkAsset[];
  cacheStats: { hits: number; misses: number; entries: number };
  durationMs: number;
}

export interface IncrementalCompiler {
  compile(changedFiles?: string[], removedFiles?: string[]): IncrementalCompileUpdate;
  updateModule(mod: ProjectModuleInput): IncrementalCompileUpdate;
  removeModule(file: string): IncrementalCompileUpdate;
  syncModules(modules: ProjectModuleInput[]): IncrementalCompileUpdate;
  getModule(file: string): ProjectModuleInput | undefined;
  listModules(): ProjectModuleInput[];
  getRevision(): number;
  getLastUpdate(): IncrementalCompileUpdate | null;
  getCache(): CompilerCache;
}

export function createIncrementalCompiler(
  options: IncrementalCompilerOptions
): IncrementalCompiler {
  const target: CompilerTarget = options.target ?? 'client';
  const cache = options.cache ?? createCompilerCache(options.maxCacheEntries ?? 256);
  const modulesMap = new Map<string, ProjectModuleInput>();
  const moduleHashes = new Map<string, string>();

  for (const mod of options.modules ?? []) {
    modulesMap.set(mod.file, mod);
    moduleHashes.set(mod.file, fnv1aHex(mod.source));
  }

  let revision = 0;
  let lastUpdate: IncrementalCompileUpdate | null = null;

  function compile(
    explicitChanged?: string[],
    explicitRemoved: string[] = []
  ): IncrementalCompileUpdate {
    const orderedModules = Array.from(modulesMap.values()).sort((a, b) =>
      a.file.localeCompare(b.file)
    );
    const prevHits = cache.getStats().hits;
    const prevMisses = cache.getStats().misses;
    const result = compileValdevraProject({
      entry: options.entry,
      modules: orderedModules,
      target,
      minify: options.minify,
      sourceMaps: options.sourceMaps,
      cache,
    });
    const endStats = cache.getStats();

    revision += 1;
    const changedFiles = explicitChanged ?? orderedModules.map((m) => m.file);
    const errorCount = result.manifest.diagnostics.filter((d) => d.severity === 'error').length;
    const warningCount = result.manifest.diagnostics.filter((d) => d.severity === 'warning').length;

    let kind: IncrementalCompileUpdate['kind'];
    if (revision === 1) {
      kind = errorCount > 0 ? 'error' : 'initial';
    } else if (errorCount > 0) {
      kind = 'error';
    } else if (
      changedFiles.length > 0 &&
      explicitRemoved.length === 0 &&
      changedFiles.every((f) => /\.css$/i.test(f))
    ) {
      kind = 'css-update';
    } else if (changedFiles.some((f) => /\.html?$/i.test(f)) || explicitRemoved.length > 0) {
      kind = 'full-reload';
    } else {
      kind = 'js-update';
    }

    const update: IncrementalCompileUpdate = {
      revision,
      kind,
      changedFiles,
      removedFiles: explicitRemoved,
      errorCount,
      warningCount,
      diagnostics: result.manifest.diagnostics,
      manifest: result.manifest,
      assets: result.assets,
      cacheStats: {
        hits: endStats.hits - prevHits,
        misses: endStats.misses - prevMisses,
        entries: endStats.entries,
      },
      durationMs: result.durationMs,
    };
    lastUpdate = update;
    return update;
  }

  function updateModule(mod: ProjectModuleInput): IncrementalCompileUpdate {
    modulesMap.set(mod.file, mod);
    moduleHashes.set(mod.file, fnv1aHex(mod.source));
    return compile([mod.file], []);
  }

  function removeModule(file: string): IncrementalCompileUpdate {
    const existed = modulesMap.delete(file);
    moduleHashes.delete(file);
    return compile([], existed ? [file] : []);
  }

  function syncModules(nextModules: ProjectModuleInput[]): IncrementalCompileUpdate {
    const nextByFile = new Map(nextModules.map((m) => [m.file, m]));
    const changed: string[] = [];
    const removed: string[] = [];

    for (const oldFile of modulesMap.keys()) {
      if (!nextByFile.has(oldFile)) {
        modulesMap.delete(oldFile);
        moduleHashes.delete(oldFile);
        removed.push(oldFile);
      }
    }

    for (const mod of nextModules) {
      const nextHash = fnv1aHex(mod.source);
      if (moduleHashes.get(mod.file) !== nextHash) {
        changed.push(mod.file);
      }
      modulesMap.set(mod.file, mod);
      moduleHashes.set(mod.file, nextHash);
    }

    return compile(changed, removed);
  }

  return {
    compile,
    updateModule,
    removeModule,
    syncModules,
    getModule: (file: string) => modulesMap.get(file),
    listModules: () => Array.from(modulesMap.values()),
    getRevision: () => revision,
    getLastUpdate: () => lastUpdate,
    getCache: () => cache,
  };
}

export interface LiveReloadScriptOptions {
  ssePath?: string;
  bannerTitle?: string;
}

export function createLiveReloadScript(options: LiveReloadScriptOptions = {}): string {
  const ssePath = JSON.stringify(options.ssePath ?? '/__valdevra/hmr');
  const titleText = JSON.stringify(options.bannerTitle ?? 'Valdevra Compiler Diagnostic');
  return [
    '<script data-valdevra-hmr="1">',
    '(function(){',
    '  if (typeof EventSource === "undefined") return;',
    `  var ssePath = ${ssePath};`,
    `  var bannerTitle = ${titleText};`,
    '  var currentRev = null;',
    '  var overlayId = "__valdevra_dev_overlay";',
    '  function clearOverlay(){',
    '    var el = document.getElementById(overlayId);',
    '    if (el && el.parentNode) el.parentNode.removeChild(el);',
    '  }',
    '  function showOverlay(msg){',
    '    clearOverlay();',
    '    var box = document.createElement("aside");',
    '    box.id = overlayId;',
    '    box.style.cssText = "position:fixed;inset:16px auto auto 16px;right:16px;z-index:2147483647;background:#0f172a;color:#f8fafc;border:2px solid #ef4444;border-radius:10px;padding:14px 16px;font-family:monospace;font-size:13px;box-shadow:0 12px 32px rgba(0,0,0,0.45);";',
    '    var head = document.createElement("div");',
    '    head.style.cssText = "font-weight:700;color:#fca5a5;margin-bottom:6px;";',
    '    head.textContent = bannerTitle;',
    '    var body = document.createElement("pre");',
    '    body.style.cssText = "margin:0;white-space:pre-wrap;word-break:break-word;color:#e2e8f0;";',
    '    body.textContent = String(msg || "Build failed");',
    '    box.appendChild(head);',
    '    box.appendChild(body);',
    '    (document.body || document.documentElement).appendChild(box);',
    '  }',
    '  function refreshStyles(rev){',
    '    var links = document.querySelectorAll("link[rel=stylesheet]");',
    '    for (var i = 0; i < links.length; i++) {',
    '      var href = links[i].getAttribute("href");',
    '      if (!href) continue;',
    '      var clean = href.split("?")[0];',
    '      links[i].setAttribute("href", clean + "?v=" + encodeURIComponent(String(rev)));',
    '    }',
    '  }',
    '  var es = new EventSource(ssePath);',
    '  es.addEventListener("connected", function(ev){',
    '    try {',
    '      var data = JSON.parse(ev.data);',
    '      if (currentRev !== null && data.revision !== currentRev) { window.location.reload(); return; }',
    '      currentRev = data.revision;',
    '    } catch {}',
    '  });',
    '  es.addEventListener("css-update", function(ev){',
    '    clearOverlay();',
    '    try { var d = JSON.parse(ev.data); currentRev = d.revision; refreshStyles(d.revision); } catch {}',
    '  });',
    '  es.addEventListener("reload", function(){',
    '    clearOverlay();',
    '    window.location.reload();',
    '  });',
    '  es.addEventListener("error-overlay", function(ev){',
    '    try { var d = JSON.parse(ev.data); showOverlay(d.message || "Compiler error"); } catch {}',
    '  });',
    '  es.addEventListener("overlay-clear", clearOverlay);',
    '})();',
    '</script>',
  ].join('\n');
}

export function injectLiveReloadHtml(html: string, options: LiveReloadScriptOptions = {}): string {
  if (html.includes('data-valdevra-hmr=')) return html;
  const script = createLiveReloadScript(options);
  if (/<\/body>/i.test(html)) {
    return html.replace(/<\/body>/i, `${script}\n</body>`);
  }
  if (/<\/head>/i.test(html)) {
    return html.replace(/<\/head>/i, `${script}\n</head>`);
  }
  return `${html}\n${script}`;
}

