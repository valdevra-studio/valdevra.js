// ---------------------------------------------------------------------------
// Valdevra.js Standalone Compiler & Bundle Pipeline (0 external deps, 0 node:*)
// ---------------------------------------------------------------------------

import { UNSAFE_KEYS } from './htmlInternals.ts';
import { fnv1aHex, setOwn, utf8 } from './runtimeInternals.ts';
export type CompilerTarget = 'client' | 'server' | 'edge';

const STATIC_IMPORT_BODY_RE =
  'import\\s+(type\\s+)?(?:(\\*\\s+as\\s+[A-Za-z_$][\\w$]*|\\{[\\s\\S]*?\\}|[A-Za-z_$][\\w$]*(?:\\s*,\\s*(?:\\{[\\s\\S]*?\\}|\\*\\s+as\\s+[A-Za-z_$][\\w$]*))?)\\s+from\\s+)?([\'"][^\'"]*[\'"])\\s*;?';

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
  namespace: boolean;
  sideEffectOnly: boolean;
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

export interface SourceReexportInfo {
  specifier: string;
  exportedNames: string[] | '*';
  line: number;
  column: number;
}

export interface SourceAnalysis {
  file: string;
  directives: Array<'use server' | 'use client'>;
  imports: SourceImportInfo[];
  exports: SourceExportInfo[];
  reexports: SourceReexportInfo[];
  styleImports: string[];
  components: Array<{ name: string; island: boolean; line: number }>;
  dynamicSplits: string[];
  hasTemplateTags: boolean;
  reactivePrimitives: string[];
  unusedLocalSymbols: string[];
  diagnostics: CompilerDiagnostic[];
}

export type CompilerDefineValue = string | number | boolean | null;

export interface CompilerPlugin {
  name: string;
  enforce?: 'pre' | 'post';
  resolveId?: (specifier: string, importer: string) => string | null | undefined;
  transform?: (
    code: string,
    id: string,
    target: CompilerTarget
  ) => string | null | undefined | { code: string };
  transformChunk?: (
    code: string,
    chunk: Omit<CompiledChunkAsset, 'code' | 'sourceMap'>
  ) => string | null | undefined;
  generateBundle?: (manifest: ChunkManifest, assets: CompiledChunkAsset[]) => void;
}

export function defineCompilerPlugin(plugin: CompilerPlugin): CompilerPlugin {
  return plugin;
}

export interface CompileSourceOptions {
  file: string;
  source: string;
  target?: CompilerTarget;
  minify?: boolean;
  sourceMaps?: boolean;
  hoistStatic?: boolean;
  foldConstants?: boolean;
  eliminateDeadBranches?: boolean;
  dropConsole?: boolean;
  define?: Record<string, CompilerDefineValue>;
  aliases?: Record<string, string>;
  plugins?: CompilerPlugin[];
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
    definedReplacements: number;
    droppedConsoleCalls: number;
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
  styleImports: string[];
  rawBytes: number;
  compiledBytes: number;
  gzipEstimateBytes: number;
  code: string;
  sourceMap: SourceMapV3 | null;
}

export interface CompiledStyleAssetMeta {
  file: string;
  cssModule: boolean;
  importedBy: string[];
  chunkIds: string[];
}

export interface ChunkManifest {
  version: 1;
  target: CompilerTarget;
  entry: string;
  entryChunk: string;
  generatedAt: string;
  chunks: Array<Omit<CompiledChunkAsset, 'code' | 'sourceMap'> & { hasSourceMap: boolean }>;
  styleAssets: CompiledStyleAssetMeta[];
  preloadLinks: string[];
  dceReport: {
    totalModules: number;
    reachableModules: number;
    eliminatedModules: string[];
    deadExports: Array<{ file: string; exportName: string }>;
    treeShakenExports: number;
    sharedChunksCount: number;
    rawBytes: number;
    compiledBytes: number;
    gzipEstimateBytes: number;
    savingsBytes: number;
    savingsPct: number;
  };
  circularDependencies: string[][];
  diagnostics: CompilerDiagnostic[];
}

export interface CompileProjectOptions {
  entry: string;
  modules: ProjectModuleInput[];
  target?: CompilerTarget;
  minify?: boolean;
  sourceMaps?: boolean;
  hoistStatic?: boolean;
  foldConstants?: boolean;
  eliminateDeadBranches?: boolean;
  dropConsole?: boolean;
  treeShakeExports?: boolean;
  splitSharedChunks?: boolean;
  sharedChunkMinRefs?: number;
  strictImports?: boolean;
  define?: Record<string, CompilerDefineValue>;
  aliases?: Record<string, string>;
  plugins?: CompilerPlugin[];
  cache?: CompilerCache;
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

export interface DualTargetBuildOptions extends Omit<CompileProjectOptions, 'target'> {
  serverTarget?: 'server' | 'edge';
}

export interface DualTargetBuildResult {
  client: CompileProjectResult;
  server: CompileProjectResult;
  sharedActionIds: string[];
  islandChunks: string[];
  ssrPreloadLinks: string[];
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
  return utf8.encode(text).length;
}

function encodeUtf8Base64(text: string): string {
  const bytes = utf8.encode(text);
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

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// ---------------------------------------------------------------------------
// Lexical Scanner & Comment/String/Regex Masking (1:1 character offsets)
// ---------------------------------------------------------------------------

export interface LexicalSpan {
  kind: 'line-comment' | 'block-comment' | 'string' | 'template-text' | 'regex';
  start: number;
  end: number;
}

const REGEX_PRECEDING_KEYWORDS = new Set([
  'return',
  'throw',
  'case',
  'default',
  'delete',
  'void',
  'typeof',
  'await',
  'yield',
  'in',
  'of',
  'instanceof',
  'else',
  'do',
  'new',
  'export',
]);

function canPrecedeRegexLiteral(source: string, slashIdx: number): boolean {
  if (slashIdx > 0 && source[slashIdx - 1] === '<') return false;
  let i = slashIdx - 1;
  while (i >= 0 && /\s/.test(source[i])) i--;
  if (i < 0) return true;
  const ch = source[i];
  if ('({[=:,;!?&|^~+-*%'.includes(ch)) {
    // Avoid treating `x++ / 2` or `x-- / 2` as regex
    if ((ch === '+' || ch === '-') && i > 0 && source[i - 1] === ch) return false;
    return true;
  }
  if (ch === '>' && i > 0 && source[i - 1] === '=') {
    return true;
  }
  if (/[A-Za-z0-9_$]/.test(ch)) {
    let start = i;
    while (start > 0 && /[A-Za-z0-9_$]/.test(source[start - 1])) start--;
    const word = source.slice(start, i + 1);
    return REGEX_PRECEDING_KEYWORDS.has(word);
  }
  return false;
}

export interface MaskedSourceResult {
  masked: string;
  spans: LexicalSpan[];
}

export function scanLexicalMask(source: string): MaskedSourceResult {
  const chars = source.split('');
  const spans: LexicalSpan[] = [];
  const maskRange = (start: number, end: number) => {
    for (let k = start; k < end; k++) {
      if (chars[k] !== '\n') chars[k] = ' ';
    }
  };

  interface TemplateContext {
    braceDepth: number;
  }
  const templateStack: TemplateContext[] = [];
  let braceDepth = 0;

  let i = 0;
  const len = source.length;
  while (i < len) {
    const ch = source[i];
    const next = i + 1 < len ? source[i + 1] : '';

    // Line comment
    if (ch === '/' && next === '/') {
      const start = i;
      i += 2;
      while (i < len && source[i] !== '\n') i++;
      spans.push({ kind: 'line-comment', start, end: i });
      maskRange(start, i);
      continue;
    }

    // Block comment
    if (ch === '/' && next === '*') {
      const start = i;
      i += 2;
      while (i < len && !(source[i] === '*' && source[i + 1] === '/')) i++;
      if (i < len) i += 2;
      spans.push({ kind: 'block-comment', start, end: i });
      maskRange(start, i);
      continue;
    }

    // Single or double quoted string
    if (ch === "'" || ch === '"') {
      const quote = ch;
      const start = i;
      i += 1;
      while (i < len) {
        if (source[i] === '\\') {
          i += 2;
          continue;
        }
        if (source[i] === quote || source[i] === '\n') {
          if (source[i] === quote) i += 1;
          break;
        }
        i += 1;
      }
      spans.push({ kind: 'string', start, end: i });
      // Keep outer quotes so `typeof window === 'undefined'` / `'use client'` shape remains visible if inspected,
      // while masking interior characters to avoid false identifier/import matches.
      maskRange(start + 1, Math.max(start + 1, i - (source[i - 1] === quote ? 1 : 0)));
      continue;
    }

    // Template literal or resuming template literal after `}`
    const resumeTemplate =
      ch === '}' &&
      templateStack.length > 0 &&
      braceDepth === templateStack[templateStack.length - 1].braceDepth;

    if (ch === '`' || resumeTemplate) {
      if (resumeTemplate) {
        templateStack.pop();
        braceDepth = Math.max(0, braceDepth - 1);
      }
      const start = i;
      i += 1;
      while (i < len) {
        if (source[i] === '\\') {
          i += 2;
          continue;
        }
        if (source[i] === '$' && source[i + 1] === '{') {
          spans.push({ kind: 'template-text', start, end: i + 2 });
          maskRange(start, i + 2);
          braceDepth += 1;
          templateStack.push({ braceDepth });
          i += 2;
          break;
        }
        if (source[i] === '`') {
          i += 1;
          spans.push({ kind: 'template-text', start, end: i });
          maskRange(start, i);
          break;
        }
        i += 1;
      }
      continue;
    }

    // Preserve unmasked <vwf-template>...</vwf-template> markup blocks verbatim
    if (
      ch === '<' &&
      source.slice(i, i + 13).toLowerCase() === '<vwf-template' &&
      (source[i + 13] === '>' || /\s/.test(source[i + 13] ?? ''))
    ) {
      const restLower = source.slice(i).toLowerCase();
      const closeRel = restLower.indexOf('</vwf-template>');
      if (closeRel > 0) {
        i += closeRel + '</vwf-template>'.length;
        continue;
      }
    }

    // Regex literal
    if (ch === '/' && next !== '/' && next !== '*' && canPrecedeRegexLiteral(source, i)) {
      const start = i;
      let j = i + 1;
      let inClass = false;
      let validRegex = false;
      while (j < len) {
        const rc = source[j];
        if (rc === '\n') break;
        if (rc === '\\') {
          j += 2;
          continue;
        }
        if (rc === '[' && !inClass) {
          inClass = true;
        } else if (rc === ']' && inClass) {
          inClass = false;
        } else if (rc === '/' && !inClass) {
          j += 1;
          while (j < len && /[a-z]/i.test(source[j])) j++;
          validRegex = true;
          break;
        }
        j += 1;
      }
      if (validRegex) {
        spans.push({ kind: 'regex', start, end: j });
        maskRange(start, j);
        i = j;
        continue;
      }
    }

    if (ch === '{') braceDepth += 1;
    else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
    i += 1;
  }

  return { masked: chars.join(''), spans };
}

/**
 * Strips line and block comments while preserving string/template/regex literals
 * and exact 1:1 character/line offsets (browser, Edge, and Node portable).
 */
export function stripCommentsLexical(source: string): string {
  const { spans } = scanLexicalMask(source);
  if (spans.length === 0) return source;
  const chars = source.split('');
  let changed = false;
  for (const span of spans) {
    if (span.kind !== 'line-comment' && span.kind !== 'block-comment') continue;
    changed = true;
    for (let k = span.start; k < span.end; k++) {
      if (chars[k] !== '\n') chars[k] = ' ';
    }
  }
  return changed ? chars.join('') : source;
}

function findBalancedPair(
  source: string,
  openIdx: number,
  openChar: string,
  closeChar: string,
  masked?: string
): number {
  const scan = masked ?? scanLexicalMask(source).masked;
  let depth = 0;
  const len = scan.length;
  for (let i = openIdx; i < len; i++) {
    const ch = scan[i];
    if (ch === openChar) depth += 1;
    else if (ch === closeChar) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function findBalancedEnd(source: string, openParenIdx: number, masked?: string): number {
  return findBalancedPair(source, openParenIdx, '(', ')', masked);
}

function findBalancedBraceEnd(source: string, openBraceIdx: number, masked?: string): number {
  return findBalancedPair(source, openBraceIdx, '{', '}', masked);
}

// ---------------------------------------------------------------------------
// Source Map v3 VLQ Generator (Monotonic Multi-Segment + Names Symbol Index)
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
  const names = Array.from(new Set((options.names ?? []).filter(Boolean)));
  const nameToIndex = new Map(names.map((n, idx) => [n, idx]));
  const mappingsPerLine: string[] = [];

  let prevSrcLine = 0;
  let prevSrcCol = 0;
  let prevNameIdx = 0;
  let monotonicSrcLineHint = 0;

  const findBestSourcePosition = (token: string, minLine: number): { line: number; col: number } | null => {
    const startLine = Math.max(0, Math.min(minLine, srcLines.length - 1));
    // Search forward from monotonic hint first
    for (let s = startLine; s < srcLines.length; s++) {
      const col = srcLines[s].indexOf(token);
      if (col >= 0) return { line: s, col };
    }
    // Bounded fallback scan for hoisted declarations
    for (let s = 0; s < startLine; s++) {
      const col = srcLines[s].indexOf(token);
      if (col >= 0) return { line: s, col };
    }
    return null;
  };

  for (let outIdx = 0; outIdx < outLines.length; outIdx++) {
    const lineText = outLines[outIdx];
    if (!lineText.trim()) {
      mappingsPerLine.push('');
      continue;
    }

    const segments: string[] = [];
    let prevOutCol = 0;

    // Emit up to 4 high-signal identifier/call tokens per line for accurate column mapping
    const tokenRe = /\b[A-Za-z_$][\w$]{1,40}\b/g;
    const seenCols = new Set<number>();
    let matchedAny = false;

    for (const m of lineText.matchAll(tokenRe)) {
      if (segments.length >= 4) break;
      const token = m[0];
      const outCol = m.index ?? 0;
      if (seenCols.has(outCol)) continue;
      const found = findBestSourcePosition(token, monotonicSrcLineHint);
      if (!found) continue;

      seenCols.add(outCol);
      matchedAny = true;
      if (found.line >= monotonicSrcLineHint) {
        monotonicSrcLineHint = found.line;
      }

      const deltaOutCol = outCol - prevOutCol;
      const deltaSrcLine = found.line - prevSrcLine;
      const deltaSrcCol = found.col - prevSrcCol;
      prevOutCol = outCol;
      prevSrcLine = found.line;
      prevSrcCol = found.col;

      const nameIdx = nameToIndex.get(token);
      if (nameIdx !== undefined) {
        const deltaName = nameIdx - prevNameIdx;
        prevNameIdx = nameIdx;
        segments.push(encodeVlqTuple([deltaOutCol, 0, deltaSrcLine, deltaSrcCol, deltaName]));
      } else {
        segments.push(encodeVlqTuple([deltaOutCol, 0, deltaSrcLine, deltaSrcCol]));
      }
    }

    if (!matchedAny) {
      const snippet = lineText.trim().slice(0, 28);
      const foundLine = findBestSourcePosition(snippet, monotonicSrcLineHint);
      const targetLine = foundLine
        ? foundLine.line
        : Math.min(outIdx, Math.max(0, srcLines.length - 1));
      const targetCol = foundLine ? foundLine.col : 0;
      if (targetLine >= monotonicSrcLineHint) monotonicSrcLineHint = targetLine;
      const deltaSrcLine = targetLine - prevSrcLine;
      const deltaSrcCol = targetCol - prevSrcCol;
      prevSrcLine = targetLine;
      prevSrcCol = targetCol;
      segments.push(encodeVlqTuple([0, 0, deltaSrcLine, deltaSrcCol]));
    }

    mappingsPerLine.push(segments.join(','));
  }

  return {
    version: 3,
    file: options.file,
    sourceRoot: '',
    sources: [options.file],
    sourcesContent: [options.source],
    names,
    mappings: mappingsPerLine.join(';'),
  };
}

// ---------------------------------------------------------------------------
// Compiler Cache (Incremental Rebuilds)
// ---------------------------------------------------------------------------

export function createCompilerCache(maxEntries = 256): CompilerCache {
  const limit = Number.isFinite(maxEntries) && maxEntries >= 1 ? Math.floor(maxEntries) : 256;
  const store = new Map<string, CompileSourceResult>();
  let hits = 0;
  let misses = 0;

  return {
    get(key: string) {
      const hit = store.get(key);
      if (hit) {
        hits += 1;
        store.delete(key);
        store.set(key, hit);
        return hit;
      }
      misses += 1;
      return undefined;
    },
    set(key: string, result: CompileSourceResult) {
      if (store.has(key)) {
        store.delete(key);
      } else if (store.size >= limit) {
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
// Source Analysis & Diagnostics (Lexically Masked)
// ---------------------------------------------------------------------------

function extractExportListNames(rawClause: string): string[] {
  const names: string[] = [];
  for (const part of rawClause.split(',')) {
    const clean = part.trim().replace(/^type\s+/, '');
    if (!clean) continue;
    const asMatch = clean.match(/^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/);
    names.push(asMatch ? asMatch[2] : clean);
  }
  return names;
}

export function analyzeValdevraSource(
  file: string,
  source: string,
  _options?: { aliases?: Record<string, string> }
): SourceAnalysis {
  const { masked } = scanLexicalMask(source);
  const directives: Array<'use server' | 'use client'> = [];
  const imports: SourceImportInfo[] = [];
  const exports: SourceExportInfo[] = [];
  const reexports: SourceReexportInfo[] = [];
  const styleImports: string[] = [];
  const components: Array<{ name: string; island: boolean; line: number }> = [];
  const dynamicSplits: string[] = [];
  const diagnostics: CompilerDiagnostic[] = [];

  // Module prologue directives (only inspect leading non-comment directives)
  const prologueLines = masked.split('\n').slice(0, 12);
  let offsetCursor = 0;
  for (const maskedLine of prologueLines) {
    const origLine = source.slice(offsetCursor, offsetCursor + maskedLine.length);
    offsetCursor += maskedLine.length + 1;
    const trimmed = maskedLine.trim();
    if (!trimmed) continue;
    if (/^['"]\s*['"]\s*;?$/.test(trimmed)) {
      if (/^\s*['"]use server['"]\s*;?/.test(origLine) && !directives.includes('use server')) {
        directives.push('use server');
      } else if (/^\s*['"]use client['"]\s*;?/.test(origLine) && !directives.includes('use client')) {
        directives.push('use client');
      } else {
        break;
      }
    } else {
      break;
    }
  }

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

  // Static imports (matched against masked code, sliced against source for specifiers)
  const staticImportRe = new RegExp(`(?:^|[\\n;])\\s*${STATIC_IMPORT_BODY_RE}`, 'gm');

  for (const m of masked.matchAll(staticImportRe)) {
    const fullMatchIdx = m.index ?? 0;
    const importKwOffset = source.indexOf('import', fullMatchIdx);
    const pos = offsetToLineCol(source, importKwOffset >= 0 ? importKwOffset : fullMatchIdx);
    const specMatchIdx = fullMatchIdx + m[0].lastIndexOf(m[3]);
    const origSpecLiteral = source.slice(specMatchIdx, specMatchIdx + m[3].length);
    const specifier = origSpecLiteral.slice(1, -1);
    const bindingPart = (m[2] ?? '').trim();
    const bindings: string[] = [];
    let isNamespace = false;

    if (bindingPart) {
      // Split potential `Default, { a, b }` or `Default, * as ns`
      const braceIdx = bindingPart.indexOf('{');
      const starIdx = bindingPart.indexOf('*');
      if (braceIdx >= 0) {
        const prefix = bindingPart.slice(0, braceIdx).replace(/,\s*$/, '').trim();
        if (prefix && !prefix.startsWith('{')) {
          bindings.push('default');
        }
        const closeBraceIdx = bindingPart.indexOf('}', braceIdx);
        const inner = bindingPart.slice(braceIdx + 1, closeBraceIdx >= 0 ? closeBraceIdx : undefined);
        for (const piece of inner.split(',')) {
          const clean = piece.trim().replace(/^type\s+/, '');
          if (!clean) continue;
          const asSplit = clean.split(/\s+as\s+/);
          bindings.push(asSplit[0].trim());
        }
      } else if (starIdx >= 0) {
        const prefix = bindingPart.slice(0, starIdx).replace(/,\s*$/, '').trim();
        if (prefix) bindings.push('default');
        isNamespace = true;
        bindings.push('*');
      } else {
        bindings.push('default');
      }
    }

    const typeOnly = Boolean(m[1]);
    const sideEffectOnly = !bindingPart;
    imports.push({
      specifier,
      kind: 'static',
      bindings,
      namespace: isNamespace,
      sideEffectOnly,
      typeOnly,
      line: pos.line,
      column: pos.column,
    });

    if (/\.css$/i.test(specifier) && !typeOnly && !styleImports.includes(specifier)) {
      styleImports.push(specifier);
    }
  }

  // Dynamic import() code-split boundaries (only in unmasked code)
  const dynamicImportRe = /\bimport\(\s*(['"][^'"]*['"])\s*\)/g;
  for (const m of masked.matchAll(dynamicImportRe)) {
    const startIdx = m.index ?? 0;
    const pos = offsetToLineCol(source, startIdx);
    const specOffset = startIdx + m[0].indexOf(m[1]);
    const origSpec = source.slice(specOffset + 1, specOffset + m[1].length - 1);
    if (!origSpec) continue;
    imports.push({
      specifier: origSpec,
      kind: 'dynamic',
      bindings: [],
      namespace: false,
      sideEffectOnly: false,
      typeOnly: false,
      line: pos.line,
      column: pos.column,
    });
    if (!dynamicSplits.includes(origSpec)) {
      dynamicSplits.push(origSpec);
    }
  }

  // Direct exports
  const exportDeclRe =
    /(?:^|[\n;])\s*export\s+(?:(default)\s+|(type|interface)\s+([A-Za-z_$][\w$]*)|(async\s+)?(function|const|let|var|class)\s+([A-Za-z_$][\w$]*))/gm;
  for (const m of masked.matchAll(exportDeclRe)) {
    const exportIdx = source.indexOf('export', m.index ?? 0);
    const pos = offsetToLineCol(source, exportIdx >= 0 ? exportIdx : m.index ?? 0);
    if (m[1] === 'default') {
      exports.push({ name: 'default', kind: 'default', line: pos.line, column: pos.column });
    } else if (m[2]) {
      exports.push({ name: m[3], kind: 'type', line: pos.line, column: pos.column });
    } else if (m[5] && m[6]) {
      const kind = m[5] === 'function' ? 'function' : m[5] === 'class' ? 'class' : 'const';
      exports.push({ name: m[6], kind, line: pos.line, column: pos.column });
    }
  }

  // Export lists & Re-exports: `export { a, b as c }`, `export { x } from './m'`, `export * from './m'`
  const reexportStarRe =
    /(?:^|[\n;])\s*export\s+\*\s+(?:as\s+([A-Za-z_$][\w$]*)\s+)?from\s+(['"][^'"]*['"])\s*;?/gm;
  for (const m of masked.matchAll(reexportStarRe)) {
    const fullIdx = m.index ?? 0;
    const exportIdx = source.indexOf('export', fullIdx);
    const pos = offsetToLineCol(source, exportIdx >= 0 ? exportIdx : fullIdx);
    const specOffset = fullIdx + m[0].lastIndexOf(m[2]);
    const specifier = source.slice(specOffset + 1, specOffset + m[2].length - 1);
    const nsName = m[1];
    if (nsName) {
      exports.push({ name: nsName, kind: 'reexport', line: pos.line, column: pos.column });
    }
    reexports.push({ specifier, exportedNames: '*', line: pos.line, column: pos.column });
    imports.push({
      specifier,
      kind: 'static',
      bindings: ['*'],
      namespace: true,
      sideEffectOnly: false,
      typeOnly: false,
      line: pos.line,
      column: pos.column,
    });
  }

  const exportBraceRe =
    /(?:^|[\n;])\s*export\s+(type\s+)?\{([\s\S]*?)\}(?:\s+from\s+(['"][^'"]*['"]))?\s*;?/gm;
  for (const m of masked.matchAll(exportBraceRe)) {
    const fullIdx = m.index ?? 0;
    const exportIdx = source.indexOf('export', fullIdx);
    const pos = offsetToLineCol(source, exportIdx >= 0 ? exportIdx : fullIdx);
    const isType = Boolean(m[1]);
    const parts = m[2].split(',').map((s) => s.trim()).filter(Boolean);
    const importedNames: string[] = [];
    const exportedNames = extractExportListNames(m[2]);
    for (const part of parts) {
      const clean = part.replace(/^type\s+/, '').trim();
      if (!clean) continue;
      const asMatch = clean.match(/^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/);
      importedNames.push(asMatch ? asMatch[1] : clean);
    }
    for (const expName of exportedNames) {
      exports.push({
        name: expName,
        kind: isType ? 'type' : m[3] ? 'reexport' : 'const',
        line: pos.line,
        column: pos.column,
      });
    }
    if (m[3] && !isType) {
      const specOffset = fullIdx + m[0].lastIndexOf(m[3]);
      const specifier = source.slice(specOffset + 1, specOffset + m[3].length - 1);
      reexports.push({ specifier, exportedNames: importedNames, line: pos.line, column: pos.column });
      imports.push({
        specifier,
        kind: 'static',
        bindings: importedNames,
        namespace: false,
        sideEffectOnly: false,
        typeOnly: false,
        line: pos.line,
        column: pos.column,
      });
    }
  }

  if (directives.includes('use client')) {
    for (const imp of imports) {
      if (imp.kind === 'static' && !imp.typeOnly && imp.specifier.startsWith('node:')) {
        diagnostics.push({
          code: 'VWF_NODE_BUILTIN_IN_CLIENT',
          severity: 'error',
          message: `Client module imports Node built-in "${imp.specifier}". Strip or move behind a "use server" boundary.`,
          file,
          line: imp.line,
          column: imp.column,
        });
      }
    }
  }

  // Components (on masked source to skip commented-out examples)
  const compRe = /(?:export\s+)?(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=\s*defineComponent\b/g;
  for (const m of masked.matchAll(compRe)) {
    const idx = m.index ?? 0;
    const pos = offsetToLineCol(source, idx);
    const tail = masked.slice(idx, idx + 600);
    const isIsland = /island\s*:\s*true/.test(tail);
    components.push({ name: m[1], island: isIsland, line: pos.line });
  }

  // Reactive primitives used (code-only)
  const reactiveSet = new Set<string>();
  for (const prim of ['signal', 'computed', 'effect', 'batch', 'createForm', 'Show', 'For']) {
    if (new RegExp(`\\b${prim}\\s*[(<]`).test(masked)) {
      reactiveSet.add(prim);
    }
  }

  // Detect unused non-exported local const/function declarations in unmasked code
  const unusedLocalSymbols: string[] = [];
  const localDeclRe = /(?:^|[\n;])\s*(?:function|const)\s+([A-Za-z_$][\w$]*)\b/gm;
  for (const m of masked.matchAll(localDeclRe)) {
    const fullPrefix = m[0];
    if (/\bexport\b/.test(fullPrefix)) continue;
    const sym = m[1];
    const refs = masked.match(new RegExp(`\\b${escapeRegExp(sym)}\\b`, 'g')) ?? [];
    if (refs.length <= 1) {
      unusedLocalSymbols.push(sym);
      const declOffset = (m.index ?? 0) + Math.max(0, m[0].indexOf(sym));
      const pos = offsetToLineCol(source, declOffset);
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
    reexports,
    styleImports,
    components,
    dynamicSplits,
    hasTemplateTags: /<vwf-template\b[^>]*>[\s\S]*?<\/vwf-template>/i.test(masked),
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
  attrs?: Record<string, { value: string; dynamic: boolean; shorthand?: boolean }>;
  children?: ParsedTemplateNode[];
  value?: string;
}

function readBalancedTemplateExpr(markup: string, startCursor: number): { expr: string; nextCursor: number } {
  let cursor = startCursor;
  let depth = 1;
  const templateStack: number[] = [];
  const len = markup.length;

  while (cursor < len && depth > 0) {
    const ch = markup[cursor];
    const next = cursor + 1 < len ? markup[cursor + 1] : '';

    if (ch === '/' && next === '/') {
      cursor += 2;
      while (cursor < len && markup[cursor] !== '\n') cursor++;
      continue;
    }
    if (ch === '/' && next === '*') {
      cursor += 2;
      while (cursor < len && !(markup[cursor] === '*' && markup[cursor + 1] === '/')) cursor++;
      if (cursor < len) cursor += 2;
      continue;
    }
    if (ch === "'" || ch === '"') {
      const quote = ch;
      cursor += 1;
      while (cursor < len) {
        if (markup[cursor] === '\\') {
          cursor += 2;
          continue;
        }
        if (markup[cursor] === quote) {
          cursor += 1;
          break;
        }
        cursor += 1;
      }
      continue;
    }

    const resumeTemplate =
      ch === '}' &&
      templateStack.length > 0 &&
      depth === templateStack[templateStack.length - 1];

    if (ch === '`' || resumeTemplate) {
      if (resumeTemplate) {
        templateStack.pop();
        depth -= 1;
      }
      cursor += 1;
      while (cursor < len) {
        if (markup[cursor] === '\\') {
          cursor += 2;
          continue;
        }
        if (markup[cursor] === '$' && markup[cursor + 1] === '{') {
          depth += 1;
          templateStack.push(depth);
          cursor += 2;
          break;
        }
        if (markup[cursor] === '`') {
          cursor += 1;
          break;
        }
        cursor += 1;
      }
      continue;
    }

    if (ch === '{') {
      depth += 1;
      cursor += 1;
      continue;
    }
    if (ch === '}') {
      depth -= 1;
      if (depth === 0) break;
      cursor += 1;
      continue;
    }
    cursor += 1;
  }

  const expr = markup.slice(startCursor, cursor).trim();
  const nextCursor = markup[cursor] === '}' ? cursor + 1 : cursor;
  return { expr, nextCursor };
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
        const attrs: Record<string, { value: string; dynamic: boolean; shorthand?: boolean }> = {};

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
          const isUnsafeAttr = UNSAFE_KEYS.has(attrName);
          const setAttr = (val: { value: string; dynamic: boolean; shorthand?: boolean }) => {
            if (isUnsafeAttr) return;
            setOwn(attrs, attrName, val);
          };
          cursor += attrName.length;
          while (cursor < markup.length && /\s/.test(markup[cursor])) cursor++;
          if (markup[cursor] !== '=') {
            setAttr({ value: 'true', dynamic: false, shorthand: true });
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
            setAttr({ value: rawVal, dynamic: false });
          } else if (markup[cursor] === '{') {
            const parsed = readBalancedTemplateExpr(markup, cursor + 1);
            cursor = parsed.nextCursor;
            setAttr({ value: parsed.expr, dynamic: true });
          }
        }
        continue;
      }

      if (markup[cursor] === '{') {
        const parsed = readBalancedTemplateExpr(markup, cursor + 1);
        cursor = parsed.nextCursor;
        if (parsed.expr) {
          nodes.push({ kind: 'expr', value: parsed.expr });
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
                return `${safeKey}: ${info.shorthand === true ? 'true' : JSON.stringify(info.value)}`;
              }
              if (/^on[A-Z]/.test(k)) {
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

const STATIC_H_KEYWORDS = new Set(['true', 'false', 'null', 'undefined']);

function isStaticHInvocation(callExpr: string): boolean {
  if (!/^h\(\s*['"][a-zA-Z][\w:-]*['"]/.test(callExpr)) return false;
  if (/\$\{/.test(callExpr)) return false;
  const { masked } = scanLexicalMask(callExpr);
  if (/=>|\?/.test(masked)) return false;
  const idRe = /[A-Za-z_$][\w$]*/g;
  idRe.lastIndex = 2; // skip leading `h(`
  let m: RegExpExecArray | null;
  while ((m = idRe.exec(masked)) !== null) {
    const id = m[0];
    const start = m.index;
    const end = start + id.length;
    if (start > 0 && masked[start - 1] === '.') return false;
    if (STATIC_H_KEYWORDS.has(id)) continue;
    if (id === 'h' && /^\s*\(/.test(masked.slice(end))) continue;
    if (/^\s*:/.test(masked.slice(end))) {
      let prev = start - 1;
      while (prev >= 0 && /\s/.test(masked[prev])) prev--;
      if (prev >= 0 && (masked[prev] === '{' || masked[prev] === ',')) continue;
    }
    return false;
  }
  return true;
}

function hoistStaticCalls(source: string): {
  code: string;
  hoistedDeclarations: string[];
  hoistedIdentifiers: string[];
} {
  const { masked } = scanLexicalMask(source);
  const declarations: string[] = [];
  const identifiers: string[] = [];
  let cursor = 0;
  let out = '';

  const hCallPattern = /\bh\(/g;
  while (cursor < source.length) {
    hCallPattern.lastIndex = cursor;
    const match = hCallPattern.exec(masked);
    if (!match) {
      out += source.slice(cursor);
      break;
    }
    const startIdx = match.index;
    const openParenIdx = startIdx + 1;
    let prevNonWs = startIdx - 1;
    while (prevNonWs >= 0 && /\s/.test(masked[prevNonWs])) prevNonWs--;
    const prevWord = /\b([A-Za-z_$][\w$]*)\s*$/.exec(
      masked.slice(Math.max(0, startIdx - 24), startIdx)
    )?.[1];
    if (
      (prevNonWs >= 0 && masked[prevNonWs] === '.') ||
      prevWord === 'function' ||
      prevWord === 'new'
    ) {
      out += source.slice(cursor, startIdx + 2);
      cursor = startIdx + 2;
      continue;
    }
    const endIdx = findBalancedEnd(source, openParenIdx, masked);
    if (endIdx < 0) {
      out += source.slice(cursor);
      break;
    }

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

  const outMasked = scanLexicalMask(out).masked;
  let insertAt = 0;
  let pos = 0;
  const directiveRe = /^\s*['"]use (?:server|client)['"]\s*;?/;
  const topImportRe = new RegExp(`^\\s*${STATIC_IMPORT_BODY_RE}`);
  while (pos < out.length) {
    const ws = /^\s*/.exec(outMasked.slice(pos))?.[0].length ?? 0;
    const start = pos + ws;
    if (start >= out.length) break;
    const dm = directiveRe.exec(out.slice(start));
    if (dm) {
      pos = start + dm[0].length;
      insertAt = pos;
      continue;
    }
    const im = topImportRe.exec(outMasked.slice(start));
    if (im) {
      pos = start + im[0].length;
      insertAt = pos;
      continue;
    }
    break;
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

function replaceMatchedMaskPositions(
  source: string,
  pattern: RegExp,
  computeReplacement: (origMatch: string, groups: RegExpExecArray) => string | null
): { code: string; count: number } {
  const { masked } = scanLexicalMask(source);
  const re = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`);
  let out = '';
  let lastIdx = 0;
  let count = 0;

  let m: RegExpExecArray | null;
  while ((m = re.exec(masked)) !== null) {
    const start = m.index;
    const end = start + m[0].length;
    const origSlice = source.slice(start, end);
    const rep = computeReplacement(origSlice, m);
    if (rep !== null) {
      out += source.slice(lastIdx, start) + rep;
      lastIdx = end;
      count += 1;
    }
    if (m[0].length === 0) re.lastIndex += 1;
  }
  out += source.slice(lastIdx);
  return { code: count > 0 ? out : source, count };
}

function serializeDefineValue(val: CompilerDefineValue): string {
  if (val === null) return 'null';
  if (typeof val === 'boolean' || typeof val === 'number') return String(val);
  return JSON.stringify(String(val));
}

function eliminateBalancedDeadBranches(source: string): { code: string; folded: number } {
  let code = source;
  let folded = 0;

  for (let pass = 0; pass < 4; pass++) {
    const { masked } = scanLexicalMask(code);
    const ifHeadRe = /\bif\s*\(\s*(true|false)\s*\)\s*\{/g;
    let changed = false;
    let out = '';
    let cursor = 0;
    let match: RegExpExecArray | null;

    while ((match = ifHeadRe.exec(masked)) !== null) {
      const start = match.index;
      if (start < cursor) continue;
      // Ensure not preceded by `else ` so we don't break `else if (...)` awkwardly without handling `else`
      const before = masked.slice(Math.max(0, start - 10), start);
      if (/\belse\s*$/.test(before)) continue;

      const cond = match[1] === 'true';
      const openBraceIdx = start + match[0].length - 1;
      const closeBraceIdx = findBalancedBraceEnd(code, openBraceIdx, masked);
      if (closeBraceIdx < 0) continue;

      const ifBody = code.slice(openBraceIdx + 1, closeBraceIdx).trim();
      const afterIf = code.slice(closeBraceIdx + 1);
      const elseMatch = afterIf.match(/^\s*else\s*\{/);

      if (elseMatch) {
        const elseOpenIdx = closeBraceIdx + 1 + elseMatch[0].length - 1;
        const elseCloseIdx = findBalancedBraceEnd(code, elseOpenIdx, masked);
        if (elseCloseIdx < 0) continue;
        const elseBody = code.slice(elseOpenIdx + 1, elseCloseIdx).trim();
        out += code.slice(cursor, start) + (cond ? ifBody : elseBody);
        cursor = elseCloseIdx + 1;
        folded += 1;
        changed = true;
      } else if (!cond) {
        out += code.slice(cursor, start) + '/* dead branch eliminated by @valdevra/compiler */';
        cursor = closeBraceIdx + 1;
        folded += 1;
        changed = true;
      }
    }

    if (!changed) break;
    out += code.slice(cursor);
    code = out;
  }

  return { code, folded };
}

function foldTargetAndConstants(
  source: string,
  target: CompilerTarget,
  options: {
    foldConsts: boolean;
    eliminateDeadBranches: boolean;
    dropConsole: boolean;
    define?: Record<string, CompilerDefineValue>;
  }
): {
  code: string;
  foldedBranches: number;
  foldedConstants: number;
  definedReplacements: number;
  droppedConsoleCalls: number;
} {
  let code = source;
  let foldedBranches = 0;
  let foldedConstants = 0;
  let definedReplacements = 0;
  let droppedConsoleCalls = 0;

  // 1. User-defined compile-time replacements (`process.env.NODE_ENV`, `__DEV__`, etc.)
  if (options.define) {
    const entries = Object.entries(options.define).sort((a, b) => b[0].length - a[0].length);
    for (const [key, val] of entries) {
      if (!key.trim()) continue;
      const serialized = serializeDefineValue(val);
      const keyPattern = new RegExp(`(?<![.\\w$])${escapeRegExp(key.trim())}(?![\\w$])`, 'g');
      const res = replaceMatchedMaskPositions(code, keyPattern, () => serialized);
      code = res.code;
      definedReplacements += res.count;
    }
  }

  // 2. Target environment flag substitutions (only in unmasked code segments)
  const isSsrTarget = target !== 'client';
  const branchReplacements: Array<[RegExp, string]> = [
    [/\bimport\.meta\.env\.SSR\b/g, String(isSsrTarget)],
    [/\btypeof\s+window\s*===\s*['"]\s*['"]/g, String(isSsrTarget)],
    [/\btypeof\s+window\s*!==\s*['"]\s*['"]/g, String(!isSsrTarget)],
  ];
  for (const [pattern, replacement] of branchReplacements) {
    const res = replaceMatchedMaskPositions(code, pattern, (origSlice) => {
      if (pattern.source.includes('window') && !origSlice.includes('undefined')) return null;
      return replacement;
    });
    code = res.code;
    foldedBranches += res.count;
  }

  // 3. Boolean equality / unary folding on literal comparisons
  if (options.foldConsts) {
    const strEq = replaceMatchedMaskPositions(
      code,
      /(['"]\s*['"])\s*(===|!==)\s*(['"]\s*['"])/g,
      (origSlice) => {
        const parsed = origSlice.match(/^(['"][^'"]*['"])\s*(===|!==)\s*(['"][^'"]*['"])$/);
        if (!parsed) return null;
        const left = parsed[1].slice(1, -1);
        const right = parsed[3].slice(1, -1);
        return String(parsed[2] === '===' ? left === right : left !== right);
      }
    );
    code = strEq.code;
    foldedBranches += strEq.count;

    const boolUnary = replaceMatchedMaskPositions(code, /!(true|false)\b/g, (orig) =>
      orig === '!true' ? 'false' : 'true'
    );
    code = boolUnary.code;
    foldedConstants += boolUnary.count;

    for (let bPass = 0; bPass < 3; bPass++) {
      const boolBinary = replaceMatchedMaskPositions(
        code,
        /\b(true|false)\s*(&&|\|\|)\s*(true|false)\b/g,
        (origSlice) => {
          const m = origSlice.match(/^(true|false)\s*(&&|\|\|)\s*(true|false)$/);
          if (!m) return null;
          const a = m[1] === 'true';
          const b = m[3] === 'true';
          return String(m[2] === '&&' ? a && b : a || b);
        }
      );
      code = boolBinary.code;
      foldedConstants += boolBinary.count;
      if (boolBinary.count === 0) break;
    }
  }

  // 4. Trivial flat if/else always folds; balanced nested branch stripping runs when eliminateDeadBranches is active
  if (options.eliminateDeadBranches) {
    const balanced = eliminateBalancedDeadBranches(code);
    code = balanced.code;
    foldedBranches += balanced.folded;
  } else {
    const constIfElse = replaceMatchedMaskPositions(
      code,
      /\bif\s*\(\s*(true|false)\s*\)\s*\{([^{}]*)\}\s*else\s*\{([^{}]*)\}/g,
      (origSlice) => {
        const m = origSlice.match(/^if\s*\(\s*(true|false)\s*\)\s*\{([^{}]*)\}\s*else\s*\{([^{}]*)\}$/);
        if (!m) return null;
        return m[1] === 'true' ? m[2].trim() : m[3].trim();
      }
    );
    code = constIfElse.code;
    foldedBranches += constIfElse.count;

    const constIfOnly = replaceMatchedMaskPositions(
      code,
      /\bif\s*\(\s*false\s*\)\s*\{([^{}]*)\}/g,
      () => '/* dead branch eliminated by @valdevra/compiler */'
    );
    code = constIfOnly.code;
    foldedBranches += constIfOnly.count;
  }

  // 5. Numeric constant folding (`+`, `-`, `*`, `/`) on code segments
  if (options.foldConsts) {
    const arithRes = replaceMatchedMaskPositions(
      code,
      /([=:(,]\s*)(\d+(?:\.\d+)?)\s*([+*/]|-)\s*(\d+(?:\.\d+)?)(\s*[;),])/g,
      (orig) => {
        const m = orig.match(/^([=:(,]\s*)(\d+(?:\.\d+)?)\s*([+*/]|-)\s*(\d+(?:\.\d+)?)(\s*[;),])$/);
        if (!m) return null;
        const a = Number(m[2]);
        const op = m[3];
        const b = Number(m[4]);
        if (op === '/' && b === 0) return null;
        const val = op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : a / b;
        if (!Number.isFinite(val)) return null;
        return `${m[1]}${val}${m[5]}`;
      }
    );
    code = arithRes.code;
    foldedConstants += arithRes.count;
  }

  // 6. Optional console.* stripping
  if (options.dropConsole) {
    const { masked } = scanLexicalMask(code);
    const consoleRe = /\bconsole\.(?:log|debug|info)\(/g;
    let out = '';
    let cursor = 0;
    let m: RegExpExecArray | null;
    while ((m = consoleRe.exec(masked)) !== null) {
      if (m.index < cursor) continue;
      const openIdx = m.index + m[0].length - 1;
      const closeIdx = findBalancedEnd(code, openIdx, masked);
      if (closeIdx < 0) continue;
      let endIdx = closeIdx + 1;
      while (endIdx < code.length && (code[endIdx] === ' ' || code[endIdx] === '\t')) endIdx++;
      if (code[endIdx] === ';') endIdx += 1;
      out += code.slice(cursor, m.index) + 'void 0;';
      cursor = endIdx;
      droppedConsoleCalls += 1;
    }
    if (droppedConsoleCalls > 0) {
      out += code.slice(cursor);
      code = out;
    }
  }

  return {
    code,
    foldedBranches,
    foldedConstants,
    definedReplacements,
    droppedConsoleCalls,
  };
}

function stripServerActionsForClient(
  source: string,
  analysis: SourceAnalysis
): { code: string; strippedCount: number } {
  let code = source;
  let strippedCount = 0;

  if (analysis.directives.includes('use server')) {
    const { masked } = scanLexicalMask(source);
    const stubs: string[] = [];
    const seenNames = new Set<string>();

    const addStub = (name: string) => {
      if (seenNames.has(name)) return;
      seenNames.add(name);
      strippedCount += 1;
      const q = JSON.stringify(name);
      stubs.push(
        `export async function ${name}() { throw new Error(${JSON.stringify(`Server action "${name}" is a client reference; invoke it with createActionClient.call(action, input).`)}); }\nObject.assign(${name}, { id: ${q}, __vwfServerAction: ${q} });`
      );
    };

    const fnHeadRe = /\bexport\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/g;
    for (const m of masked.matchAll(fnHeadRe)) {
      const openIdx = (m.index ?? 0) + m[0].length - 1;
      if (findBalancedEnd(source, openIdx, masked) < 0) continue;
      addStub(m[1]);
    }

    const constActionRe = /\bexport\s+const\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*\(|defineServerAction\b|defineAction\b)/g;
    for (const m of masked.matchAll(constActionRe)) {
      addStub(m[1]);
    }

    if (stubs.length > 0) {
      return {
        code: `// Client RPC stubs generated by @valdevra/compiler (stripped server-only code)\n${stubs.join('\n')}\n`,
        strippedCount,
      };
    }
  }

  // Strip node:* imports from client bundles (lexically masked)
  const { masked: nodeMasked } = scanLexicalMask(code);
  const nodeImportRe =
    /(?:^|\n)\s*import\s+(?:(?:type\s+)?(?:\*\s+as\s+[A-Za-z_$][\w$]*|\{[^}]*\}|[A-Za-z_$][\w$]*(?:\s*,\s*(?:\{[^}]*\}|\*\s+as\s+[A-Za-z_$][\w$]*))?)\s+from\s+)?(['"][^'"]*['"])\s*;?\n?/gm;
  let afterNodeOut = '';
  let nodeCursor = 0;
  for (const m of nodeMasked.matchAll(nodeImportRe)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    const specOffset = start + m[0].lastIndexOf(m[1]);
    const spec = code.slice(specOffset + 1, specOffset + m[1].length - 1);
    if (spec.startsWith('node:')) {
      afterNodeOut += code.slice(nodeCursor, start) + (m[0].startsWith('\n') ? '\n' : '');
      nodeCursor = end;
      strippedCount += 1;
    }
  }
  if (nodeCursor > 0) {
    afterNodeOut += code.slice(nodeCursor);
    code = afterNodeOut;
  }

  // Balanced replacement for defineServerAction({ ... }) & defineAction({ ... }) in client bundles
  const actionMasked = scanLexicalMask(code).masked;
  const callRe = /\bdefine(?:Server)?Action\s*\(/g;
  let out = '';
  let cursor = 0;
  let m: RegExpExecArray | null;
  while ((m = callRe.exec(actionMasked)) !== null) {
    if (m.index < cursor) continue;
    const openIdx = m.index + m[0].length - 1;
    const closeIdx = findBalancedEnd(code, openIdx, actionMasked);
    if (closeIdx < 0) continue;
    const fullCall = code.slice(m.index, closeIdx + 1);
    const idMatch = fullCall.match(/\bid\s*:\s*(['"])([^'"]+)\1/);
    if (!idMatch) continue;
    out +=
      code.slice(cursor, m.index) +
      `/*#__PURE__*/ ({ id: ${JSON.stringify(idMatch[2])}, __vwfClientRpcStub: true })`;
    cursor = closeIdx + 1;
    strippedCount += 1;
  }
  if (cursor > 0) {
    out += code.slice(cursor);
    code = out;
  }

  return { code, strippedCount };
}

function compactJavaScript(source: string): string {
  const { spans } = scanLexicalMask(source);
  const protectedMap = new Map<number, LexicalSpan>();
  for (const sp of spans) {
    protectedMap.set(sp.start, sp);
  }

  let out = '';
  let i = 0;
  const len = source.length;
  let pendingSpace = false;

  while (i < len) {
    const sp = protectedMap.get(i);
    if (sp) {
      if (sp.kind === 'line-comment') {
        i = sp.end;
        continue;
      }
      if (sp.kind === 'block-comment') {
        const text = source.slice(sp.start, sp.end);
        if (text.includes('#__PURE__')) {
          if (pendingSpace && out && !out.endsWith('\n')) out += ' ';
          out += text;
          pendingSpace = true;
        }
        i = sp.end;
        continue;
      }
      // String, template, or regex literal -> preserve verbatim!
      if (pendingSpace && out && /[A-Za-z0-9_$]/.test(out[out.length - 1]) && /^[A-Za-z0-9_$]/.test(source[sp.start])) {
        out += ' ';
      }
      out += source.slice(sp.start, sp.end);
      pendingSpace = false;
      i = sp.end;
      continue;
    }

    const ch = source[i];
    if (ch === '\n') {
      if (out && !out.endsWith('\n')) out += '\n';
      pendingSpace = false;
      i += 1;
      continue;
    }
    if (ch === ' ' || ch === '\t' || ch === '\r') {
      pendingSpace = true;
      i += 1;
      continue;
    }

    if (pendingSpace && out) {
      const prev = out[out.length - 1];
      if (prev !== '\n' && !'{};(),[]'.includes(prev) && !'{};(),[]'.includes(ch)) {
        out += ' ';
      } else if (/[A-Za-z0-9_$]/.test(prev) && /[A-Za-z0-9_$]/.test(ch)) {
        out += ' ';
      }
    }
    out += ch;
    pendingSpace = false;
    i += 1;
  }

  return out.replace(/\n{2,}/g, '\n').trim();
}

export function compileValdevraSource(options: CompileSourceOptions): CompileSourceResult {
  const started = performance.now();
  const target: CompilerTarget = options.target ?? 'client';
  const diagnostics: CompilerDiagnostic[] = [];

  // Run pre-plugins & regular plugins transform hooks
  let initialSource = options.source;
  const plugins = [...(options.plugins ?? [])].sort((a, b) => {
    const rank = (p: CompilerPlugin) => (p.enforce === 'pre' ? -1 : p.enforce === 'post' ? 1 : 0);
    return rank(a) - rank(b);
  });

  for (const plugin of plugins) {
    if (plugin.enforce !== 'post' && plugin.transform) {
      const res = plugin.transform(initialSource, options.file, target);
      if (typeof res === 'string') initialSource = res;
      else if (res && typeof res.code === 'string') initialSource = res.code;
    }
  }

  const analysis = analyzeValdevraSource(options.file, initialSource, { aliases: options.aliases });
  diagnostics.push(...analysis.diagnostics);

  let code = initialSource;
  let templatesCompiled = 0;

  // Pass 1: Compile <vwf-template>...</vwf-template> markup (skip inside comments/strings)
  const { masked: tplMasked } = scanLexicalMask(code);
  const tplRe = /<vwf-template\b[^>]*>([\s\S]*?)<\/vwf-template>/gi;
  let tplOut = '';
  let tplCursor = 0;
  for (const m of tplMasked.matchAll(tplRe)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    const origMatch = code.slice(start, end);
    const innerMatch = origMatch.match(/^<vwf-template\b[^>]*>([\s\S]*?)<\/vwf-template>$/i);
    if (!innerMatch) continue;
    templatesCompiled += 1;
    const nodes = parseTemplateMarkup(innerMatch[1]);
    tplOut += code.slice(tplCursor, start) + templateNodesToHCode(nodes);
    tplCursor = end;
  }
  if (tplCursor > 0) {
    code = tplOut + code.slice(tplCursor);
  }

  // Pass 2: Server/Client boundary stripping for client targets
  let strippedServerBlocks = 0;
  if (target === 'client') {
    const stripped = stripServerActionsForClient(code, analysis);
    code = stripped.code;
    strippedServerBlocks = stripped.strippedCount;
  }

  // Pass 3: Target branch elimination, define replacement & constant folding
  const eliminateBranches =
    options.eliminateDeadBranches !== undefined
      ? options.eliminateDeadBranches
      : options.minify === true;
  const folded = foldTargetAndConstants(code, target, {
    foldConsts: options.foldConstants !== false,
    eliminateDeadBranches: eliminateBranches,
    dropConsole: options.dropConsole === true,
    define: options.define,
  });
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

  // Post-transform plugin hooks
  for (const plugin of plugins) {
    if (plugin.enforce === 'post' && plugin.transform) {
      const res = plugin.transform(code, options.file, target);
      if (typeof res === 'string') code = res;
      else if (res && typeof res.code === 'string') code = res.code;
    }
  }

  // Pass 5: Minify / compact when requested (string/regex/comment safe)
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
      definedReplacements: folded.definedReplacements,
      droppedConsoleCalls: folded.droppedConsoleCalls,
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
// Multi-Module Project Compiler, Cycle Graph & Shared Chunk Splitting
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

function applyAliasSpecifier(specifier: string, aliases?: Record<string, string>): { resolved: string; matched: boolean } {
  if (!aliases) return { resolved: specifier, matched: false };
  const sorted = Object.entries(aliases).sort((a, b) => b[0].length - a[0].length);
  for (const [pattern, replacement] of sorted) {
    if (pattern.endsWith('/*')) {
      const prefix = pattern.slice(0, -1);
      if (specifier.startsWith(prefix)) {
        const rest = specifier.slice(prefix.length);
        const repBase = replacement.endsWith('/*') ? replacement.slice(0, -1) : replacement.replace(/\/$/, '') + '/';
        return { resolved: `${repBase}${rest}`, matched: true };
      }
    } else if (specifier === pattern) {
      return { resolved: replacement, matched: true };
    }
  }
  return { resolved: specifier, matched: false };
}

function resolveModulePath(
  fromFile: string,
  specifier: string,
  byFile: Map<string, ProjectModuleInput>,
  aliases?: Record<string, string>,
  plugins?: CompilerPlugin[]
): { resolved: string | null; isLocalLike: boolean } {
  if (plugins) {
    for (const plugin of plugins) {
      if (plugin.resolveId) {
        const pluginHit = plugin.resolveId(specifier, fromFile);
        if (pluginHit && byFile.has(pluginHit)) {
          return { resolved: pluginHit, isLocalLike: true };
        }
      }
    }
  }

  if (byFile.has(specifier)) return { resolved: specifier, isLocalLike: true };
  const aliased = applyAliasSpecifier(specifier, aliases);
  const effectiveSpec = aliased.resolved;
  const isLocalLike = aliased.matched || effectiveSpec.startsWith('.');

  if (byFile.has(effectiveSpec)) return { resolved: effectiveSpec, isLocalLike: true };
  const joined = effectiveSpec.startsWith('.')
    ? normalizeModuleSpecifier(fromFile, effectiveSpec)
    : effectiveSpec;

  const candidates = [
    joined,
    `${joined}.ts`,
    `${joined}.tsx`,
    `${joined}.js`,
    `${joined}.mts`,
    `${joined}/index.ts`,
    `${joined}/index.tsx`,
    `${joined}/index.js`,
  ];
  for (const c of candidates) {
    if (byFile.has(c)) return { resolved: c, isLocalLike: true };
  }
  return { resolved: null, isLocalLike };
}

function isSymbolReferencedOutsideSpan(
  maskedSource: string,
  symbol: string,
  start: number,
  end: number
): boolean {
  const withoutDecl =
    maskedSource.slice(0, start) + ' '.repeat(Math.max(0, end - start)) + maskedSource.slice(end);
  const refRe = new RegExp(`(?<![.\\w$])${escapeRegExp(symbol)}(?![\\w$])`);
  return refRe.test(withoutDecl);
}

function pruneUnusedExportsInCode(code: string, unusedExportNames: Set<string>): { code: string; prunedCount: number } {
  if (unusedExportNames.size === 0) return { code, prunedCount: 0 };
  let out = code;
  let prunedCount = 0;

  for (const expName of unusedExportNames) {
    // Prune pure exported constant literals/arrow fns or unused helper functions
    const pureConstRe = new RegExp(
      `(?:^|[\\n;])\\s*export\\s+const\\s+${escapeRegExp(expName)}\\s*=\\s*(?:['"\`][^'"\`\\n]*['"\`]|\\d+(?:\\.\\d+)?|true|false|null)\\s*;?`,
      'g'
    );
    const { masked } = scanLexicalMask(out);
    const m = pureConstRe.exec(masked);
    if (m) {
      const start = m.index;
      const end = start + m[0].length;
      if (isSymbolReferencedOutsideSpan(masked, expName, start, end)) {
        continue;
      }
      const lead = m[0].startsWith('\n') ? '\n' : m[0].startsWith(';') ? ';' : '';
      out = out.slice(0, start) + lead + out.slice(end);
      prunedCount += 1;
      continue;
    }

    const fnRe = new RegExp(
      `(?:^|[\\n;])\\s*export\\s+(?:async\\s+)?function\\s+${escapeRegExp(expName)}\\s*\\(`,
      'g'
    );
    const fnMasked = scanLexicalMask(out).masked;
    const fnMatch = fnRe.exec(fnMasked);
    if (fnMatch) {
      const start = fnMatch.index;
      const parenIdx = start + fnMatch[0].length - 1;
      const parenClose = findBalancedEnd(out, parenIdx, fnMasked);
      if (parenClose >= 0) {
        const bodyBraceOpen = fnMasked.indexOf('{', parenClose);
        if (bodyBraceOpen >= 0 && fnMasked.slice(parenClose + 1, bodyBraceOpen).indexOf(';') < 0) {
          const bodyBraceClose = findBalancedBraceEnd(out, bodyBraceOpen, fnMasked);
          if (bodyBraceClose >= 0) {
            const end = bodyBraceClose + 1;
            if (isSymbolReferencedOutsideSpan(fnMasked, expName, start, end)) {
              continue;
            }
            const lead = fnMatch[0].startsWith('\n') ? '\n' : fnMatch[0].startsWith(';') ? ';' : '';
            out = out.slice(0, start) + lead + out.slice(end);
            prunedCount += 1;
          }
        }
      }
    }
  }

  return { code: out.replace(/\n{3,}/g, '\n\n'), prunedCount };
}

export function detectCircularModuleDependencies(edges: Map<string, string[]>): string[][] {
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

export function compileValdevraProject(options: CompileProjectOptions): CompileProjectResult {
  const start = performance.now();
  const target: CompilerTarget = options.target ?? 'client';
  const cache = options.cache ?? createCompilerCache();
  const byFile = new Map(options.modules.map((m) => [m.file, m]));

  const compiledByFile = new Map<string, CompileSourceResult>();
  const staticEdges = new Map<string, string[]>();
  const dynamicEdges = new Map<string, string[]>();
  const styleTargets = new Map<string, { cssModule: boolean; importedBy: Set<string>; chunkIds: Set<string> }>();
  const allDiagnostics: CompilerDiagnostic[] = [];

  const defineFingerprint = options.define ? fnv1aHex(JSON.stringify(options.define)) : 'nodef';
  const aliasFingerprint = options.aliases ? fnv1aHex(JSON.stringify(options.aliases)) : 'noalias';
  const pluginFingerprint = options.plugins?.map((p) => p.name).join(',') || 'noplug';
  const optionsSignature = `${target}:${options.minify ? 'min' : 'dev'}:${
    options.sourceMaps !== false ? 'map' : 'nomap'
  }:${options.hoistStatic !== false ? 1 : 0}${options.foldConstants !== false ? 1 : 0}:${
    options.eliminateDeadBranches ?? 'auto'
  }:${options.dropConsole ? 'nocons' : 'cons'}:${defineFingerprint}:${aliasFingerprint}:${pluginFingerprint}`;

  for (const mod of options.modules) {
    const cacheKey = `${optionsSignature}:${mod.file}:${fnv1aHex(mod.source)}`;
    let compiled = cache.get(cacheKey);
    if (!compiled) {
      compiled = compileValdevraSource({
        file: mod.file,
        source: mod.source,
        target,
        minify: options.minify,
        sourceMaps: options.sourceMaps,
        hoistStatic: options.hoistStatic,
        foldConstants: options.foldConstants,
        eliminateDeadBranches: options.eliminateDeadBranches,
        dropConsole: options.dropConsole,
        define: options.define,
        aliases: options.aliases,
        plugins: options.plugins,
      });
      cache.set(cacheKey, compiled);
    }
    compiledByFile.set(mod.file, compiled);
    allDiagnostics.push(...compiled.diagnostics);

    const sEdges: string[] = [];
    const dEdges: string[] = [];
    for (const imp of compiled.analysis.imports) {
      if (imp.typeOnly) continue;
      const { resolved, isLocalLike } = resolveModulePath(
        mod.file,
        imp.specifier,
        byFile,
        options.aliases,
        options.plugins
      );

      if (/\.css$/i.test(imp.specifier)) {
        const cssPath = resolved ?? normalizeModuleSpecifier(mod.file, imp.specifier);
        let entry = styleTargets.get(cssPath);
        if (!entry) {
          entry = {
            cssModule: /\.module\.css$/i.test(cssPath),
            importedBy: new Set<string>(),
            chunkIds: new Set<string>(),
          };
          styleTargets.set(cssPath, entry);
        }
        entry.importedBy.add(mod.file);
      }

      if (!resolved) {
        if (isLocalLike && !/\.css$/i.test(imp.specifier)) {
          allDiagnostics.push({
            code: 'VWF_UNRESOLVED_IMPORT',
            severity: options.strictImports ? 'error' : 'warning',
            message: `Unresolved local module import "${imp.specifier}" from "${mod.file}".`,
            file: mod.file,
            line: imp.line,
            column: imp.column,
          });
        }
        continue;
      }

      if (imp.kind === 'dynamic') {
        if (!dEdges.includes(resolved)) dEdges.push(resolved);
      } else {
        if (!sEdges.includes(resolved)) sEdges.push(resolved);
      }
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

  // Compute export usage across reachable modules (supporting `export *`, re-exports & namespace imports)
  const deadExports: Array<{ file: string; exportName: string }> = [];
  const usedBindingsByTarget = new Map<string, Set<string>>();
  for (const modFile of allReachable) {
    const comp = compiledByFile.get(modFile);
    if (!comp) continue;
    for (const imp of comp.analysis.imports) {
      const { resolved } = resolveModulePath(
        modFile,
        imp.specifier,
        byFile,
        options.aliases,
        options.plugins
      );
      if (!resolved) continue;
      let set = usedBindingsByTarget.get(resolved);
      if (!set) {
        set = new Set<string>();
        usedBindingsByTarget.set(resolved, set);
      }
      for (const b of imp.bindings) set.add(b);
    }
  }

  const deadExportMapByFile = new Map<string, Set<string>>();
  for (const modFile of allReachable) {
    if (modFile === options.entry) continue;
    const comp = compiledByFile.get(modFile);
    if (!comp) continue;
    const used = usedBindingsByTarget.get(modFile) ?? new Set<string>();
    const hasWildcardConsumer = used.has('*');
    if (hasWildcardConsumer) continue;
    for (const exp of comp.analysis.exports) {
      if (exp.kind === 'type' || exp.name === 'default') continue;
      if (!used.has(exp.name)) {
        deadExports.push({ file: modFile, exportName: exp.name });
        let fSet = deadExportMapByFile.get(modFile);
        if (!fSet) {
          fSet = new Set<string>();
          deadExportMapByFile.set(modFile, fSet);
        }
        fSet.add(exp.name);
      }
    }
  }

  // Optional intra-module dead export pruning
  const shouldTreeShakeExports =
    options.treeShakeExports === true ||
    (options.treeShakeExports !== false && options.minify === true);
  let treeShakenExports = 0;
  const effectiveCodeByFile = new Map<string, string>();
  for (const [f, comp] of compiledByFile.entries()) {
    let code = comp.code;
    if (shouldTreeShakeExports && byFile.get(f)?.sideEffects !== true) {
      const unused = deadExportMapByFile.get(f);
      if (unused && unused.size > 0) {
        const pruned = pruneUnusedExportsInCode(code, unused);
        code = pruned.code;
        treeShakenExports += pruned.prunedCount;
      }
    }
    effectiveCodeByFile.set(f, code);
  }

  // Common / Shared chunk splitting across async & island subgraphs
  const splitShared = options.splitSharedChunks !== false;
  const minSharedRefs =
    typeof options.sharedChunkMinRefs === 'number' && Number.isFinite(options.sharedChunkMinRefs)
      ? Math.max(2, Math.floor(options.sharedChunkMinRefs))
      : 2;
  const asyncOwnersByModule = new Map<string, Set<string>>();

  if (splitShared && asyncSubgraphs.size >= minSharedRefs) {
    for (const [asyncRoot, mods] of asyncSubgraphs.entries()) {
      for (const m of mods) {
        if (m === asyncRoot) continue;
        let owners = asyncOwnersByModule.get(m);
        if (!owners) {
          owners = new Set<string>();
          asyncOwnersByModule.set(m, owners);
        }
        owners.add(asyncRoot);
      }
    }
  }

  const sharedGroupsByOwnerKey = new Map<string, { owners: string[]; modules: string[] }>();
  const sharedModulesSet = new Set<string>();
  for (const [modFile, owners] of asyncOwnersByModule.entries()) {
    if (owners.size >= minSharedRefs) {
      sharedModulesSet.add(modFile);
      const ownerList = Array.from(owners).sort();
      const key = ownerList.join('|');
      let grp = sharedGroupsByOwnerKey.get(key);
      if (!grp) {
        grp = { owners: ownerList, modules: [] };
        sharedGroupsByOwnerKey.set(key, grp);
      }
      grp.modules.push(modFile);
    }
  }

  // Assemble deterministic ChunkAssets (shared -> async/island -> entry)
  const makeAsset = (
    id: string,
    kind: CompiledChunkAsset['kind'],
    moduleList: string[],
    chunkImports: string[] = [],
    preload: string[] = []
  ): CompiledChunkAsset => {
    const ordered = [...moduleList];
    const cleanId = id.replace(/[^a-zA-Z0-9_-]/g, '-').replace(/^-+|-+$/g, '') || 'chunk';
    let combinedCode = ordered
      .map((f) => `/* module:${f} */\n${effectiveCodeByFile.get(f) ?? ''}`)
      .join('\n');

    const styleSet = new Set<string>();
    for (const f of ordered) {
      for (const s of compiledByFile.get(f)?.analysis.styleImports ?? []) {
        const resolvedStyle =
          resolveModulePath(f, s, byFile, options.aliases, options.plugins).resolved ??
          normalizeModuleSpecifier(f, s);
        styleSet.add(resolvedStyle);
        const stEntry = styleTargets.get(resolvedStyle);
        if (stEntry) stEntry.chunkIds.add(cleanId);
      }
    }

    const preliminaryHash = fnv1aHex(combinedCode);
    const chunkMetaBase: Omit<CompiledChunkAsset, 'code' | 'sourceMap'> = {
      id: cleanId,
      fileName: `chunks/${cleanId}.${preliminaryHash}.js`,
      kind,
      hash: preliminaryHash,
      modules: ordered,
      imports: chunkImports,
      preload,
      styleImports: Array.from(styleSet),
      rawBytes: ordered.reduce((sum, f) => sum + (compiledByFile.get(f)?.metrics.rawBytes ?? 0), 0),
      compiledBytes: utf8Bytes(combinedCode),
      gzipEstimateBytes: Math.max(24, Math.round(utf8Bytes(combinedCode) * 0.42)),
    };

    if (options.plugins) {
      for (const plugin of options.plugins) {
        if (plugin.transformChunk) {
          const updated = plugin.transformChunk(combinedCode, chunkMetaBase);
          if (typeof updated === 'string') combinedCode = updated;
        }
      }
    }

    const hash = fnv1aHex(combinedCode);
    const compiledBytes = utf8Bytes(combinedCode);
    const gzipEstimateBytes = Math.max(24, Math.round(compiledBytes * 0.42));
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
      imports: chunkImports,
      preload,
      styleImports: Array.from(styleSet),
      rawBytes: chunkMetaBase.rawBytes,
      compiledBytes,
      gzipEstimateBytes,
      code: combinedCode,
      sourceMap: chunkMap,
    };
  };

  // 1. Emit shared chunks
  const sharedChunks: CompiledChunkAsset[] = [];
  const sharedFileNamesByOwner = new Map<string, string[]>();
  let sharedIdx = 0;
  for (const grp of sharedGroupsByOwnerKey.values()) {
    const label =
      sharedGroupsByOwnerKey.size === 1
        ? 'shared'
        : `shared-${sharedIdx++}`;
    const sharedAsset = makeAsset(label, 'shared', grp.modules);
    sharedChunks.push(sharedAsset);
    for (const ownerRoot of grp.owners) {
      let arr = sharedFileNamesByOwner.get(ownerRoot);
      if (!arr) {
        arr = [];
        sharedFileNamesByOwner.set(ownerRoot, arr);
      }
      arr.push(sharedAsset.fileName);
    }
  }

  // 2. Emit async / island chunks (first pass without nested dynamic fileNames, then link dynamic deps)
  const asyncAssetByRoot = new Map<string, CompiledChunkAsset>();
  const islandOrAsyncChunks: CompiledChunkAsset[] = [];
  for (const [asyncRoot, mods] of asyncSubgraphs.entries()) {
    const ownedMods = mods.filter((m) => !sharedModulesSet.has(m));
    const finalMods = ownedMods.length > 0 ? ownedMods : mods;
    const rootComp = compiledByFile.get(asyncRoot);
    const isIsland = (rootComp?.analysis.components.some((c) => c.island)) ?? false;
    const baseName = asyncRoot.split('/').pop()?.replace(/\.[^.]+$/, '') ?? 'async';
    const sharedDeps = sharedFileNamesByOwner.get(asyncRoot) ?? [];
    const asset = makeAsset(
      baseName,
      isIsland ? 'island' : 'async',
      finalMods,
      sharedDeps,
      sharedDeps.map((fn) => `/${fn}`)
    );
    asyncAssetByRoot.set(asyncRoot, asset);
    islandOrAsyncChunks.push(asset);
  }

  // Link nested dynamic imports between async chunks
  for (const asset of islandOrAsyncChunks) {
    const nestedAsyncFiles: string[] = [];
    for (const modFile of asset.modules) {
      for (const dyn of dynamicEdges.get(modFile) ?? []) {
        const targetAsset = asyncAssetByRoot.get(dyn);
        if (targetAsset && targetAsset.fileName !== asset.fileName && !asset.imports.includes(targetAsset.fileName)) {
          nestedAsyncFiles.push(targetAsset.fileName);
        }
      }
    }
    if (nestedAsyncFiles.length > 0) {
      asset.imports = [...asset.imports, ...nestedAsyncFiles];
      asset.preload = [...asset.preload, ...nestedAsyncFiles.map((f) => `/${f}`)];
    }
  }

  // 3. Emit entry chunk
  const entryModules = Array.from(staticReachable);
  const directEntryAsyncDeps: string[] = [];
  for (const modFile of entryModules) {
    for (const dyn of dynamicEdges.get(modFile) ?? []) {
      const targetAsset = asyncAssetByRoot.get(dyn);
      if (targetAsset && !directEntryAsyncDeps.includes(targetAsset.fileName)) {
        directEntryAsyncDeps.push(targetAsset.fileName);
      }
    }
  }
  const entryPreload = [...sharedChunks, ...islandOrAsyncChunks].map((c) => `/${c.fileName}`);
  const entryAsset = makeAsset('main', 'entry', entryModules, directEntryAsyncDeps, entryPreload);

  const assets: CompiledChunkAsset[] = [entryAsset, ...sharedChunks, ...islandOrAsyncChunks];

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
    (href) => `<link rel="modulepreload" href="${escapeScriptAttr(href)}" />`
  );

  const styleAssets: CompiledStyleAssetMeta[] = Array.from(styleTargets.entries()).map(
    ([file, info]) => ({
      file,
      cssModule: info.cssModule,
      importedBy: Array.from(info.importedBy),
      chunkIds: Array.from(info.chunkIds),
    })
  );

  const manifest: ChunkManifest = {
    version: 1,
    target,
    entry: options.entry,
    entryChunk: entryAsset.fileName,
    generatedAt: new Date().toISOString(),
    chunks: assets.map(({ code: _code, sourceMap, ...meta }) => ({
      ...meta,
      hasSourceMap: sourceMap !== null,
    })),
    styleAssets,
    preloadLinks,
    dceReport: {
      totalModules: options.modules.length,
      reachableModules: allReachable.size,
      eliminatedModules,
      deadExports,
      treeShakenExports,
      sharedChunksCount: sharedChunks.length,
      rawBytes: totalRawBytes,
      compiledBytes: activeCompiledBytes,
      gzipEstimateBytes: activeGzipBytes,
      savingsBytes,
      savingsPct,
    },
    circularDependencies: cycles,
    diagnostics: allDiagnostics,
  };

  if (options.plugins) {
    for (const plugin of options.plugins) {
      if (plugin.generateBundle) {
        plugin.generateBundle(manifest, assets);
      }
    }
  }

  return {
    manifest,
    assets,
    cacheStats: cache.getStats(),
    durationMs: Number((performance.now() - start).toFixed(2)),
  };
}

export function compileValdevraDualTarget(options: DualTargetBuildOptions): DualTargetBuildResult {
  const started = performance.now();
  const sharedCache = options.cache ?? createCompilerCache();
  const serverTarget: 'server' | 'edge' = options.serverTarget ?? 'server';

  const client = compileValdevraProject({
    ...options,
    target: 'client',
    cache: sharedCache,
  });
  const server = compileValdevraProject({
    ...options,
    target: serverTarget,
    cache: sharedCache,
  });

  const actionIds = new Set<string>();
  for (const asset of client.assets) {
    for (const m of asset.code.matchAll(/__vwfServerAction:\s*"([^"]+)"|id:\s*"([^"]+)",\s*__vwfClientRpcStub:\s*true/g)) {
      const id = m[1] || m[2];
      if (id) actionIds.add(id);
    }
  }

  const islandChunks = client.manifest.chunks
    .filter((c) => c.kind === 'island')
    .map((c) => c.fileName);

  return {
    client,
    server,
    sharedActionIds: Array.from(actionIds),
    islandChunks,
    ssrPreloadLinks: client.manifest.preloadLinks,
    durationMs: Number((performance.now() - started).toFixed(2)),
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
  define?: Record<string, CompilerDefineValue>;
  aliases?: Record<string, string>;
  plugins?: CompilerPlugin[];
  splitSharedChunks?: boolean;
  treeShakeExports?: boolean;
  cache?: CompilerCache;
  maxCacheEntries?: number;
}

export interface IncrementalCompileUpdate {
  revision: number;
  kind: 'initial' | 'js-update' | 'css-update' | 'full-reload' | 'error';
  changedFiles: string[];
  removedFiles: string[];
  affectedFiles: string[];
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
  const reverseDeps = new Map<string, Set<string>>();

  for (const mod of options.modules ?? []) {
    modulesMap.set(mod.file, mod);
    moduleHashes.set(mod.file, fnv1aHex(mod.source));
  }

  function rebuildReverseDeps(): void {
    reverseDeps.clear();
    const byFile = modulesMap;
    for (const [file, mod] of byFile.entries()) {
      const analysis = analyzeValdevraSource(file, mod.source, { aliases: options.aliases });
      for (const imp of analysis.imports) {
        if (imp.typeOnly) continue;
        const { resolved } = resolveModulePath(file, imp.specifier, byFile, options.aliases, options.plugins);
        if (!resolved) continue;
        let deps = reverseDeps.get(resolved);
        if (!deps) {
          deps = new Set<string>();
          reverseDeps.set(resolved, deps);
        }
        deps.add(file);
      }
    }
  }

  function collectAffectedFiles(roots: string[]): string[] {
    const visited = new Set<string>();
    const queue = [...roots];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      if (visited.has(cur)) continue;
      visited.add(cur);
      for (const parent of reverseDeps.get(cur) ?? []) {
        if (!visited.has(parent)) queue.push(parent);
      }
    }
    return Array.from(visited);
  }

  rebuildReverseDeps();

  let revision = 0;
  let lastUpdate: IncrementalCompileUpdate | null = null;

  function compile(
    explicitChanged?: string[],
    explicitRemoved: string[] = []
  ): IncrementalCompileUpdate {
    const orderedModules = Array.from(modulesMap.values()).sort((a, b) =>
      a.file.localeCompare(b.file)
    );
    const changedFiles = explicitChanged ?? orderedModules.map((m) => m.file);
    const affectedSet = new Set<string>(collectAffectedFiles([...changedFiles, ...explicitRemoved]));
    rebuildReverseDeps();
    for (const f of collectAffectedFiles(changedFiles)) {
      affectedSet.add(f);
    }
    const affectedFiles = Array.from(affectedSet);

    const prevHits = cache.getStats().hits;
    const prevMisses = cache.getStats().misses;
    const result = compileValdevraProject({
      entry: options.entry,
      modules: orderedModules,
      target,
      minify: options.minify,
      sourceMaps: options.sourceMaps,
      define: options.define,
      aliases: options.aliases,
      plugins: options.plugins,
      splitSharedChunks: options.splitSharedChunks,
      treeShakeExports: options.treeShakeExports,
      cache,
    });
    const endStats = cache.getStats();

    revision += 1;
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
      affectedFiles,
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
  nonce?: string;
}

function serializeInlineScriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function escapeScriptAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function isSafeLiveReloadNonce(value: string | undefined): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 256 &&
    // eslint-disable-next-line no-control-regex
    !/[\s\u0000-\u001f\u007f]/.test(value)
  );
}

export function createLiveReloadScript(options: LiveReloadScriptOptions = {}): string {
  const ssePath = serializeInlineScriptJson(options.ssePath ?? '/__valdevra/hmr');
  const titleText = serializeInlineScriptJson(options.bannerTitle ?? 'Valdevra Compiler Diagnostic');
  const nonceAttr = isSafeLiveReloadNonce(options.nonce)
    ? ` nonce="${escapeScriptAttr(options.nonce)}"`
    : '';
  return [
    `<script data-valdevra-hmr="1"${nonceAttr}>`,
    '(function(){',
    'if(typeof EventSource==="undefined")return;',
    `var ssePath=${ssePath},bannerTitle=${titleText},currentRev=null,overlayId="__valdevra_dev_overlay";`,
    'function clearOverlay(){var el=document.getElementById(overlayId);if(el&&el.parentNode)el.parentNode.removeChild(el);}',
    'function showOverlay(msg){',
    'clearOverlay();',
    'var box=document.createElement("aside");box.id=overlayId;',
    'box.style.cssText="position:fixed;inset:16px auto auto 16px;right:16px;z-index:2147483647;background:#0f172a;color:#f8fafc;border:2px solid #ef4444;border-radius:10px;padding:14px 16px;font-family:monospace;font-size:13px;box-shadow:0 12px 32px rgba(0,0,0,0.45);";',
    'var head=document.createElement("div");head.style.cssText="font-weight:700;color:#fca5a5;margin-bottom:6px;";head.textContent=bannerTitle;',
    'var body=document.createElement("pre");body.style.cssText="margin:0;white-space:pre-wrap;word-break:break-word;color:#e2e8f0;";body.textContent=String(msg||"Build failed");',
    'box.appendChild(head);box.appendChild(body);(document.body||document.documentElement).appendChild(box);}',
    'function refreshStyles(rev){',
    'var links=document.querySelectorAll("link[rel=stylesheet]");',
    'for(var i=0;i<links.length;i++){',
    'var href=links[i].getAttribute("href");',
    'if(!href||/^data:/i.test(href))continue;',
    'var h=href.indexOf("#"),hash=h>=0?href.slice(h):"",u=(h>=0?href.slice(0,h):href).replace(/[?&]v=[^&]*/g,"").replace(/^([^?]*)&/,"$1?");',
    'links[i].setAttribute("href",u+(u.indexOf("?")<0?"?":"&")+"v="+encodeURIComponent(rev)+hash);}',
    '  }',
    'var es=new EventSource(ssePath);',
    'es.addEventListener("connected",function(ev){try{var d=JSON.parse(ev.data);if(currentRev!==null&&d.revision!==currentRev){window.location.reload();return;}currentRev=d.revision;}catch{}});',
    'es.addEventListener("css-update",function(ev){clearOverlay();try{var d=JSON.parse(ev.data);currentRev=d.revision;refreshStyles(d.revision);}catch{}});',
    'es.addEventListener("reload",function(){clearOverlay();window.location.reload();});',
    'es.addEventListener("error-overlay",function(ev){try{var d=JSON.parse(ev.data);showOverlay(d.message||"Compiler error");}catch{}});',
    'es.addEventListener("overlay-clear",clearOverlay);',
    '})();',
    '</script>',
  ].join('\n');
}

export function injectLiveReloadHtml(html: string, options: LiveReloadScriptOptions = {}): string {
  if (html.includes('data-valdevra-hmr=')) return html;
  const script = createLiveReloadScript(options);
  if (/<\/body>/i.test(html)) {
    return html.replace(/<\/body>/i, (match) => `${script}\n${match}`);
  }
  if (/<\/head>/i.test(html)) {
    return html.replace(/<\/head>/i, (match) => `${script}\n${match}`);
  }
  return `${html}\n${script}`;
}

