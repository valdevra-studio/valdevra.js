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

export function escapeHtmlAttr(str: string): string {
  return escapeHtmlText(str).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function safeNonceAttr(nonce?: string): string {
  return typeof nonce === 'string' &&
    nonce.length > 0 &&
    nonce.length <= 256 &&
    // eslint-disable-next-line no-control-regex
    !/[\s\u0000-\u001f\u007f]/.test(nonce)
    ? ` nonce="${escapeHtmlAttr(nonce)}"`
    : '';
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

// eslint-disable-next-line no-control-regex
export const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
export const HTTP_HIER_RE = /^https?:\/\//i;
export const BAD_HTTP_RE = /^https?:(?!\/\/)/i;
export const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function hasHttpUserinfo(raw: string): boolean {
  if (!HTTP_HIER_RE.test(raw)) return false;
  try {
    const u = new URL(raw);
    return !!(u.username || u.password);
  } catch {
    return true;
  }
}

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



