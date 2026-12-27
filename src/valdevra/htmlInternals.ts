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

export function escapeJsonForScript(raw: string): string {
  return raw
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function isSafeCspNonce(value: string | undefined): value is string {
  return (
    typeof value === 'string' &&
    !!value &&
    value.length <= 256 &&
    // eslint-disable-next-line no-control-regex
    !/[\s\u0000-\u001f\u007f]/.test(value)
  );
}

export function safeNonceAttr(nonce?: string): string {
  return isSafeCspNonce(nonce) ? ` nonce="${escapeHtmlAttr(nonce)}"` : '';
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
// eslint-disable-next-line no-control-regex
export const CONTROL_CHAR_GLOBAL_RE = /[\u0000-\u001f\u007f]/g;
export const HTTP_HIER_RE = /^https?:\/\//i;
export const BAD_HTTP_RE = /^https?:(?!\/\/)/i;
export const HTTP_HEADER_TOKEN_RE = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
export const CSS_PROP_NAME_RE = /^(?:--[\w-]+|[a-zA-Z][\w-]*)$/;
// eslint-disable-next-line no-control-regex
export const UNSAFE_CSS_RE = /[\u0000-\u001f\u007f{}]|<\/?style|expression\s*\(|(?:^|[\s;])(?:behavior|-moz-binding)\s*:|javascript:|vbscript:/i;
export const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
export const SRI_TOKEN_RE = /^(?:sha256|sha384|sha512)-[A-Za-z0-9+/]+={0,2}(?:\s+(?:sha256|sha384|sha512)-[A-Za-z0-9+/]+={0,2})*$/;

export function isSafeIntegrity(integrity: string): boolean {
  if (CONTROL_CHAR_RE.test(integrity)) return false;
  const trimmed = integrity.trim();
  return trimmed.length > 0 && trimmed.length <= 512 && SRI_TOKEN_RE.test(trimmed);
}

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



