/**
 * Internal shared HTML5 scanning and escaping primitives for Valdevra core modules.
 * Kept out of public package barrels (`@valdevra/core`, `@valdevra/core/security`).
 */

export function escapeHtmlText(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export const VOID_HTML_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

export const HTML_COMMENT_RE = /<!--(?:(-?>)|[\s\S]*?(?:(--!?>)|$))/y;

export const HTTP_HIER_RE = /^https?:\/\//i;
export const BAD_HTTP_RE = /^https?:(?!\/\/)/i;
export const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function scanTagEnd(input: string, ltIndex: number): number {
  let quote: string | null = null;
  for (let i = ltIndex + 1; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return i;
    }
  }
  return -1;
}



