import { CONTROL_CHAR_RE, UNSAFE_KEYS } from './htmlInternals.ts';
import { own as hasOwn } from './runtimeInternals.ts';
import { computed, signal, type ComputedSignal, type Signal } from './signals.ts';

// ---------------------------------------------------------------------------
// Valdevra.js Internationalization (i18n) & Localization Engine
// Portable across Browser, Edge Workers, and Node.js (0 node:* imports)
// ---------------------------------------------------------------------------

export type TextDirection = 'ltr' | 'rtl';
export type LocaleRoutingStrategy = 'prefix-except-default' | 'prefix-always';

export interface PluralTranslationMap {
  zero?: string;
  one?: string;
  two?: string;
  few?: string;
  many?: string;
  other: string;
}

export type TranslationLeaf = string | PluralTranslationMap;
export type TranslationMessages = {
  [key: string]: TranslationLeaf | TranslationMessages;
};

export type TranslationCatalogs = Record<string, TranslationMessages>;

export interface MissingTranslationEvent {
  locale: string;
  key: string;
  timestamp: string;
}

export interface CreateI18nOptions<TCatalog extends TranslationCatalogs = TranslationCatalogs> {
  defaultLocale: Extract<keyof TCatalog, string> | string;
  initialLocale?: string;
  supportedLocales?: readonly string[];
  fallbackLocale?: string;
  messages: TCatalog;
  onMissingTranslation?: (event: MissingTranslationEvent) => void;
}

export interface I18nCatalogDiagnostic {
  defaultLocale: string;
  defaultKeyCount: number;
  locales: Record<
    string,
    {
      direction: TextDirection;
      presentKeys: number;
      missingKeys: string[];
      extraKeys: string[];
      coveragePct: number;
    }
  >;
  missingLookupCount: number;
  recentMissingLookups: MissingTranslationEvent[];
}

export interface I18nInstance<TCatalog extends TranslationCatalogs = TranslationCatalogs> {
  readonly locale: Signal<string>;
  readonly direction: ComputedSignal<TextDirection>;
  readonly loadedLocales: ComputedSignal<string[]>;
  readonly loadingLocales: ComputedSignal<string[]>;
  readonly supportedLocales: readonly string[];
  readonly defaultLocale: string;
  setLocale(nextLocale: string): string;
  hasKey(key: string, targetLocale?: string): boolean;
  isLocaleLoaded(locale: string): boolean;
  getDocumentAttributes(overrideLocale?: string): { lang: string; dir: TextDirection };
  t(
    key: string,
    params?: Record<string, string | number | boolean | undefined>,
    overrideLocale?: string
  ): string;
  tStrict(
    key: string,
    params?: Record<string, string | number | boolean | undefined>,
    overrideLocale?: string
  ): string;
  loadLocale(
    locale: string,
    loader: () => Promise<TranslationMessages> | TranslationMessages
  ): Promise<void>;
  preloadLocales(
    loaders: Record<string, () => Promise<TranslationMessages> | TranslationMessages>
  ): Promise<string[]>;
  mergeMessages(locale: string, nextMessages: TranslationMessages): void;
  formatNumber(
    value: number,
    options?: Intl.NumberFormatOptions,
    overrideLocale?: string
  ): string;
  formatCurrency(
    value: number,
    currency: string,
    overrideLocale?: string,
    options?: Intl.NumberFormatOptions
  ): string;
  formatDate(
    date: Date | number | string,
    options?: Intl.DateTimeFormatOptions,
    overrideLocale?: string,
    timeZone?: string
  ): string;
  formatRelativeTime(
    value: number,
    unit: Intl.RelativeTimeFormatUnit,
    overrideLocale?: string
  ): string;
  formatList(
    items: readonly string[],
    options?: { type?: 'conjunction' | 'disjunction' | 'unit'; style?: 'long' | 'short' | 'narrow' },
    overrideLocale?: string
  ): string;
  validateCatalogCompleteness(): I18nCatalogDiagnostic;
}

export const RTL_LANGUAGE_CODES = new Set([
  'ar',
  'dv',
  'fa',
  'he',
  'iw',
  'ku',
  'ps',
  'sd',
  'ug',
  'ur',
  'yi',
]);



export function normalizeLocale(raw: string): string {
  const cleaned = raw.trim().replace(/_/g, '-');
  if (!cleaned) return 'en';
  const parts = cleaned.split('-').filter(Boolean);
  if (parts.length === 0) return 'en';
  const lang = parts[0].toLowerCase();
  if (parts.length === 1) return lang;
  const rest = parts.slice(1).map((seg) => {
    if (seg.length === 2) return seg.toUpperCase();
    if (seg.length === 4) return seg[0].toUpperCase() + seg.slice(1).toLowerCase();
    return seg;
  });
  return [lang, ...rest].join('-');
}

export function isRtlLocale(locale: string): boolean {
  const primary = normalizeLocale(locale).split('-')[0].toLowerCase();
  return RTL_LANGUAGE_CODES.has(primary);
}

export function getLocaleDirection(locale: string): TextDirection {
  return isRtlLocale(locale) ? 'rtl' : 'ltr';
}

function matchSupportedLocale(
  candidate: string,
  supported: readonly string[]
): string | undefined {
  const norm = normalizeLocale(candidate);
  const exact = supported.find((s) => normalizeLocale(s).toLowerCase() === norm.toLowerCase());
  if (exact) return normalizeLocale(exact);
  const lang = norm.split('-')[0].toLowerCase();
  const baseMatch = supported.find(
    (s) => normalizeLocale(s).split('-')[0].toLowerCase() === lang
  );
  return baseMatch ? normalizeLocale(baseMatch) : undefined;
}

export function parseAcceptLanguageHeader(header: string): Array<{ locale: string; q: number }> {
  return header
    .split(',')
    .map((item) => {
      const [rawLoc, ...params] = item.trim().split(';');
      if (!rawLoc || rawLoc === '*') return null;
      let q = 1;
      for (const p of params) {
        const qMatch = /^q\s*=(.*)$/i.exec(p.trim());
        if (!qMatch) continue;
        const val = qMatch[1].trim();
        if (!/^(?:0(?:\.\d+)?|1(?:\.0+)?)$/.test(val)) {
          q = 0;
          break;
        }
        const parsed = Number(val);
        q = Number.isFinite(parsed) ? Math.min(1, Math.max(0, parsed)) : 0;
      }
      return { locale: normalizeLocale(rawLoc), q };
    })
    .filter((entry): entry is { locale: string; q: number } => Boolean(entry && entry.q > 0))
    .sort((a, b) => b.q - a.q);
}

export type LocaleDetectionSource = 'path' | 'query' | 'cookie' | 'header' | 'default';

export function detectLocaleFromRequest(
  requestOrHeaders:
    | Request
    | { headers?: Record<string, string | undefined>; url?: string }
    | Headers,
  options: {
    supportedLocales: readonly string[];
    defaultLocale: string;
    queryParam?: string;
    cookieName?: string;
    detectPathPrefix?: boolean;
  }
): {
  locale: string;
  source: LocaleDetectionSource;
  direction: TextDirection;
} {
  const supported =
    options.supportedLocales.length > 0 ? options.supportedLocales : [options.defaultLocale];
  const fallback = normalizeLocale(options.defaultLocale);
  const queryKey = options.queryParam ?? 'locale';
  const cookieKey = options.cookieName ?? 'vwf_locale';
  const detectPathPrefix = options.detectPathPrefix ?? true;

  let urlStr: string | undefined;
  let acceptLanguage = '';
  let cookieHeader = '';

  const readHeader = (name: string): string => {
    if (typeof Headers !== 'undefined' && requestOrHeaders instanceof Headers) {
      return requestOrHeaders.get(name) ?? '';
    }
    if ('headers' in requestOrHeaders && requestOrHeaders.headers) {
      const hdrs = requestOrHeaders.headers;
      if (typeof Headers !== 'undefined' && hdrs instanceof Headers) {
        return hdrs.get(name) ?? '';
      }
      const record = hdrs as Record<string, string | undefined>;
      const lower = name.toLowerCase();
      const keys = Object.keys(record);
      const hit =
        keys.find((k) => k === name && record[k] != null) ??
        keys.find((k) => k.toLowerCase() === lower && record[k] != null);
      return hit !== undefined ? record[hit] ?? '' : '';
    }
    return '';
  };

  if ('url' in requestOrHeaders && typeof requestOrHeaders.url === 'string') {
    urlStr = requestOrHeaders.url;
  }
  acceptLanguage = readHeader('accept-language');
  cookieHeader = readHeader('cookie');

  if (urlStr) {
    try {
      const u = new URL(urlStr, 'http://valdevra.local');
      const queryVal = u.searchParams.get(queryKey);
      if (queryVal) {
        const matched = matchSupportedLocale(queryVal, supported);
        if (matched) {
          return { locale: matched, source: 'query', direction: getLocaleDirection(matched) };
        }
      }
      if (detectPathPrefix) {
        const pathMatched = stripLocalePrefix(u.pathname, supported);
        if (pathMatched.locale) {
          return {
            locale: pathMatched.locale,
            source: 'path',
            direction: getLocaleDirection(pathMatched.locale),
          };
        }
      }
    } catch {
      // Ignore malformed URL
    }
  }

  if (cookieHeader) {
    for (const pair of cookieHeader.split(';')) {
      const eqIdx = pair.indexOf('=');
      if (eqIdx === -1) continue;
      const k = pair.slice(0, eqIdx).trim();
      const v = pair.slice(eqIdx + 1).trim();
      if (k === cookieKey && v) {
        try {
          const matched = matchSupportedLocale(decodeURIComponent(v), supported);
          if (matched) {
            return { locale: matched, source: 'cookie', direction: getLocaleDirection(matched) };
          }
        } catch {
          // Ignore malformed cookie encoding
        }
      }
    }
  }

  if (acceptLanguage) {
    const weighted = parseAcceptLanguageHeader(acceptLanguage);
    for (const candidate of weighted) {
      const matched = matchSupportedLocale(candidate.locale, supported);
      if (matched) {
        return { locale: matched, source: 'header', direction: getLocaleDirection(matched) };
      }
    }
  }

  return {
    locale: fallback,
    source: 'default',
    direction: getLocaleDirection(fallback),
  };
}

export function localizePath(
  rawPath: string,
  locale: string,
  defaultLocale: string,
  strategy: LocaleRoutingStrategy = 'prefix-except-default'
): string {
  const cleanPath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
  const normLoc = normalizeLocale(locale);
  const normDef = normalizeLocale(defaultLocale);

  if (strategy === 'prefix-except-default' && normLoc.toLowerCase() === normDef.toLowerCase()) {
    return cleanPath;
  }
  return cleanPath === '/' ? `/${normLoc}` : `/${normLoc}${cleanPath}`;
}

export function stripLocalePrefix(
  rawPath: string,
  supportedLocales: readonly string[]
): { locale: string | null; path: string } {
  const clean = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
  const suffixIdx = clean.search(/[?#]/);
  const pathname = suffixIdx >= 0 ? clean.slice(0, suffixIdx) : clean;
  const suffix = suffixIdx >= 0 ? clean.slice(suffixIdx) : '';
  const segments = pathname.split('/');
  const first = segments[1] ?? '';
  if (!first) return { locale: null, path: clean };
  const matched = matchSupportedLocale(first, supportedLocales);
  if (!matched) return { locale: null, path: clean };
  const remaining = `/${segments.slice(2).join('/')}`;
  const normalizedPath = remaining === '/' ? '/' : remaining.replace(/\/+$/, '') || '/';
  return { locale: matched, path: `${normalizedPath}${suffix}` };
}

export function buildHreflangAlternates(options: {
  baseUrl: string;
  path: string;
  locales: readonly string[];
  defaultLocale: string;
  strategy?: LocaleRoutingStrategy;
  includeXDefault?: boolean;
}): Array<{ hreflang: string; href: string }> {
  const cleanBase = options.baseUrl.replace(/\/+$/, '');
  const strategy = options.strategy ?? 'prefix-except-default';
  const list = options.locales.map((loc) => {
    const norm = normalizeLocale(loc);
    const localized = localizePath(options.path, norm, options.defaultLocale, strategy);
    return {
      hreflang: norm,
      href: `${cleanBase}${localized}`,
    };
  });
  if (options.includeXDefault !== false) {
    const defaultPath = localizePath(
      options.path,
      options.defaultLocale,
      options.defaultLocale,
      strategy
    );
    list.push({
      hreflang: 'x-default',
      href: `${cleanBase}${defaultPath}`,
    });
  }
  return list;
}

export function serializeLocaleCookie(
  locale: string,
  options: {
    cookieName?: string;
    maxAgeSeconds?: number;
    path?: string;
    sameSite?: 'Lax' | 'Strict' | 'None';
    secure?: boolean;
  } = {}
): string {
  const name = (options.cookieName ?? 'vwf_locale').replace(/[^a-zA-Z0-9_-]/g, '') || 'vwf_locale';
  const rawPath = options.path ?? '/';
  if (CONTROL_CHAR_RE.test(rawPath) || rawPath.includes(';')) {
    throw new Error(`Invalid locale cookie path containing control or delimiter characters: "${rawPath}"`);
  }
  const sameSite = options.sameSite ?? 'Lax';
  if (sameSite !== 'Lax' && sameSite !== 'Strict' && sameSite !== 'None') {
    throw new Error(`Invalid locale cookie SameSite attribute: "${String(sameSite)}"`);
  }
  const rawMaxAge = options.maxAgeSeconds;
  const maxAgeSeconds =
    rawMaxAge !== undefined && Number.isFinite(rawMaxAge)
      ? Math.max(0, Math.floor(rawMaxAge))
      : 60 * 60 * 24 * 365;
  const value = encodeURIComponent(normalizeLocale(locale));
  const parts = [
    `${name}=${value}`,
    `Path=${rawPath}`,
    `Max-Age=${maxAgeSeconds}`,
    `SameSite=${sameSite}`,
  ];
  if (options.secure !== false) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

function isPluralTranslationMap(value: unknown): value is PluralTranslationMap {
  return (
    typeof value === 'object' &&
    value !== null &&
    'other' in value &&
    typeof (value as PluralTranslationMap).other === 'string'
  );
}

function resolveMessageNode(
  catalog: TranslationMessages | undefined,
  key: string
): TranslationLeaf | undefined {
  if (!catalog || !key) return undefined;
  const parts = key.split('.');
  let cur: unknown = catalog;
  for (const part of parts) {
    if (!part || UNSAFE_KEYS.has(part) || typeof cur !== 'object' || cur === null) {
      return undefined;
    }
    if (!hasOwn.call(cur, part)) {
      return undefined;
    }
    cur = (cur as Record<string, unknown>)[part];
  }
  if (typeof cur === 'string' || isPluralTranslationMap(cur)) {
    return cur;
  }
  return undefined;
}

function collectLeafKeys(obj: TranslationMessages, prefix = '', out: string[] = []): string[] {
  for (const [key, val] of Object.entries(obj)) {
    if (UNSAFE_KEYS.has(key)) continue;
    const full = prefix ? `${prefix}.${key}` : key;
    if (typeof val === 'string' || isPluralTranslationMap(val)) {
      out.push(full);
    } else if (typeof val === 'object' && val !== null) {
      collectLeafKeys(val as TranslationMessages, full, out);
    }
  }
  return out;
}

function deepMergeCatalog(
  base: TranslationMessages,
  addition: TranslationMessages
): TranslationMessages {
  const out: TranslationMessages = { ...base };
  for (const [key, val] of Object.entries(addition)) {
    if (UNSAFE_KEYS.has(key)) continue;
    const existing = out[key];
    if (
      typeof val === 'object' &&
      val !== null &&
      !isPluralTranslationMap(val) &&
      typeof existing === 'object' &&
      existing !== null &&
      !isPluralTranslationMap(existing)
    ) {
      out[key] = deepMergeCatalog(
        existing as TranslationMessages,
        val as TranslationMessages
      );
    } else {
      out[key] = val;
    }
  }
  return out;
}

function interpolateTemplate(
  template: string,
  params?: Record<string, string | number | boolean | undefined>
): string {
  if (!params) return template;
  return template.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_match, name: string) => {
    const val = hasOwn.call(params, name) ? params[name] : undefined;
    return val === undefined ? '' : String(val);
  });
}

export function createI18n<TCatalog extends TranslationCatalogs = TranslationCatalogs>(
  options: CreateI18nOptions<TCatalog>
): I18nInstance<TCatalog> {
  const defaultLocale = normalizeLocale(String(options.defaultLocale));
  const fallbackLocale = normalizeLocale(options.fallbackLocale ?? defaultLocale);
  const initialMessages: TranslationCatalogs = {};
  for (const [loc, msgs] of Object.entries(options.messages)) {
    const rawLoc = loc.trim();
    if (!rawLoc || UNSAFE_KEYS.has(rawLoc)) continue;
    const norm = normalizeLocale(rawLoc);
    if (!norm || UNSAFE_KEYS.has(norm)) continue;
    initialMessages[norm] = msgs;
  }

  const rawSupported =
    options.supportedLocales && options.supportedLocales.length > 0
      ? options.supportedLocales
      : Object.keys(initialMessages);
  const supportedSet = new Set<string>();
  for (const loc of rawSupported) {
    const raw = loc.trim();
    if (!raw || UNSAFE_KEYS.has(raw)) continue;
    const norm = normalizeLocale(raw);
    if (norm && !UNSAFE_KEYS.has(norm)) supportedSet.add(norm);
  }
  const supportedLocales = Array.from(supportedSet);

  const catalogsSignal = signal<TranslationCatalogs>(initialMessages);
  const loadingLocalesSignal = signal<string[]>([]);
  const localeSignal = signal<string>(
    normalizeLocale(options.initialLocale ?? defaultLocale)
  );
  const direction = computed<TextDirection>(() => getLocaleDirection(localeSignal.get()));
  const loadedLocales = computed<string[]>(() => Object.keys(catalogsSignal.get()));

  const inFlightLoads = new Map<string, Promise<void>>();
  const missingLookups: MissingTranslationEvent[] = [];
  let totalMissingLookups = 0;

  const selectPluralTemplate = (
    leaf: TranslationLeaf,
    locale: string,
    countParam: unknown
  ): string => {
    if (typeof leaf === 'string') return leaf;
    const rawNum =
      countParam === null || countParam === undefined || countParam === '' || typeof countParam === 'boolean'
        ? 1
        : typeof countParam === 'number'
          ? countParam
          : Number(countParam);
    const num = Number.isFinite(rawNum) ? rawNum : 1;
    if (num === 0 && leaf.zero !== undefined) {
      return leaf.zero;
    }
    try {
      const category = new Intl.PluralRules(locale).select(Number.isFinite(num) ? num : 1);
      const selected = leaf[category as keyof PluralTranslationMap];
      return selected ?? leaf.other;
    } catch {
      return num === 1 && leaf.one !== undefined ? leaf.one : leaf.other;
    }
  };

  const hasKey = (key: string, targetLocale?: string): boolean => {
    const rawTarget = targetLocale?.trim();
    if (rawTarget && UNSAFE_KEYS.has(rawTarget)) return false;
    const loc = normalizeLocale(targetLocale ?? localeSignal.get());
    const catalogs = catalogsSignal.peek();
    const catalog = hasOwn.call(catalogs, loc) ? catalogs[loc] : undefined;
    return resolveMessageNode(catalog, key) !== undefined;
  };

  const isLocaleLoaded = (locale: string): boolean => {
    const norm = normalizeLocale(locale);
    return hasOwn.call(catalogsSignal.peek(), norm);
  };

  const getDocumentAttributes = (
    overrideLocale?: string
  ): { lang: string; dir: TextDirection } => {
    const lang = normalizeLocale(overrideLocale ?? localeSignal.get());
    return { lang, dir: getLocaleDirection(lang) };
  };

  const resolveLeafWithFallback = (
    key: string,
    overrideLocale?: string
  ): { resolvedLeaf?: TranslationLeaf; activeLocale: string; resolvedInLocale: string } => {
    const activeLocale = normalizeLocale(overrideLocale ?? localeSignal.get());
    const catalogs = catalogsSignal.get();
    const candidates = [activeLocale];
    const baseLang = activeLocale.split('-')[0];
    if (baseLang && baseLang !== activeLocale) candidates.push(baseLang);
    if (!candidates.includes(fallbackLocale)) candidates.push(fallbackLocale);
    if (!candidates.includes(defaultLocale)) candidates.push(defaultLocale);

    for (const candidate of candidates) {
      if (!hasOwn.call(catalogs, candidate)) continue;
      const found = resolveMessageNode(catalogs[candidate], key);
      if (found !== undefined) {
        return { resolvedLeaf: found, activeLocale, resolvedInLocale: candidate };
      }
    }
    return { activeLocale, resolvedInLocale: activeLocale };
  };

  const t: I18nInstance<TCatalog>['t'] = (key, params, overrideLocale) => {
    const { resolvedLeaf, activeLocale, resolvedInLocale } = resolveLeafWithFallback(
      key,
      overrideLocale
    );

    if (resolvedLeaf === undefined) {
      const event: MissingTranslationEvent = {
        locale: activeLocale,
        key,
        timestamp: new Date().toISOString(),
      };
      totalMissingLookups += 1;
      missingLookups.push(event);
      if (missingLookups.length > 50) missingLookups.shift();
      options.onMissingTranslation?.(event);
      return key;
    }

    const template = selectPluralTemplate(resolvedLeaf, resolvedInLocale, params?.count);
    return interpolateTemplate(template, params);
  };

  const tStrict: I18nInstance<TCatalog>['tStrict'] = (key, params, overrideLocale) => {
    const { resolvedLeaf, activeLocale, resolvedInLocale } = resolveLeafWithFallback(
      key,
      overrideLocale
    );
    if (resolvedLeaf === undefined) {
      throw new Error(`Missing i18n translation key "${key}" for locale "${activeLocale}".`);
    }
    const template = selectPluralTemplate(resolvedLeaf, resolvedInLocale, params?.count);
    return interpolateTemplate(template, params);
  };

  const setLocale = (nextLocale: string): string => {
    const norm = normalizeLocale(nextLocale);
    const matched = matchSupportedLocale(norm, supportedLocales) ?? norm;
    localeSignal.set(matched);
    return matched;
  };

  const mergeMessages = (locale: string, nextMessages: TranslationMessages): void => {
    const rawLoc = locale.trim();
    if (!rawLoc || UNSAFE_KEYS.has(rawLoc)) return;
    const norm = normalizeLocale(rawLoc);
    if (!norm || UNSAFE_KEYS.has(norm)) return;
    const current = catalogsSignal.peek();
    const existing = hasOwn.call(current, norm) ? current[norm] : {};
    catalogsSignal.set({
      ...current,
      [norm]: deepMergeCatalog(existing, nextMessages),
    });
  };

  const loadLocale = async (
    locale: string,
    loader: () => Promise<TranslationMessages> | TranslationMessages
  ): Promise<void> => {
    const rawLoc = locale.trim();
    if (!rawLoc || UNSAFE_KEYS.has(rawLoc)) return;
    const norm = normalizeLocale(rawLoc);
    if (!norm || UNSAFE_KEYS.has(norm)) return;
    const existingPromise = inFlightLoads.get(norm);
    if (existingPromise) return existingPromise;

    if (!loadingLocalesSignal.peek().includes(norm)) {
      loadingLocalesSignal.set([...loadingLocalesSignal.peek(), norm]);
    }

    const task = Promise.resolve()
      .then(() => loader())
      .then((msgs) => {
        mergeMessages(norm, msgs);
      })
      .finally(() => {
        inFlightLoads.delete(norm);
        loadingLocalesSignal.set(loadingLocalesSignal.peek().filter((l) => l !== norm));
      });

    inFlightLoads.set(norm, task);
    return task;
  };

  const preloadLocales: I18nInstance<TCatalog>['preloadLocales'] = async (loaders) => {
    const validEntries = Object.entries(loaders).filter(([loc]) => {
      const rawLoc = loc.trim();
      if (!rawLoc || UNSAFE_KEYS.has(rawLoc)) return false;
      const norm = normalizeLocale(rawLoc);
      return Boolean(norm && !UNSAFE_KEYS.has(norm));
    });
    await Promise.all(validEntries.map(([loc, loader]) => loadLocale(loc, loader)));
    return validEntries.map(([loc]) => normalizeLocale(loc.trim()));
  };

  const formatNumber: I18nInstance<TCatalog>['formatNumber'] = (
    value,
    formatOpts,
    overrideLocale
  ) => {
    const loc = normalizeLocale(overrideLocale ?? localeSignal.get());
    return new Intl.NumberFormat(loc, formatOpts).format(value);
  };

  const isValidCurrencyCode = (currency: string): boolean => {
    const trimmed = currency.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(trimmed)) return false;
    try {
      new Intl.NumberFormat('en', { style: 'currency', currency: trimmed });
      return true;
    } catch {
      return false;
    }
  };

  const formatCurrency: I18nInstance<TCatalog>['formatCurrency'] = (
    value,
    currency,
    overrideLocale,
    formatOpts
  ) => {
    const loc = normalizeLocale(overrideLocale ?? localeSignal.get());
    const normalizedCurrency = currency.trim().toUpperCase();
    if (!isValidCurrencyCode(normalizedCurrency)) {
      throw new RangeError(`Invalid ISO 4217 currency code "${currency}"`);
    }
    return new Intl.NumberFormat(loc, {
      style: 'currency',
      currency: normalizedCurrency,
      ...formatOpts,
    }).format(value);
  };

  const formatDate: I18nInstance<TCatalog>['formatDate'] = (
    date,
    formatOpts,
    overrideLocale,
    timeZone
  ) => {
    const loc = normalizeLocale(overrideLocale ?? localeSignal.get());
    const d = date instanceof Date ? date : new Date(date);
    return new Intl.DateTimeFormat(loc, {
      ...(formatOpts ?? { dateStyle: 'medium' }),
      ...(timeZone ? { timeZone } : {}),
    }).format(d);
  };

  const formatRelativeTime: I18nInstance<TCatalog>['formatRelativeTime'] = (
    value,
    unit,
    overrideLocale
  ) => {
    const loc = normalizeLocale(overrideLocale ?? localeSignal.get());
    return new Intl.RelativeTimeFormat(loc, { numeric: 'auto' }).format(value, unit);
  };

  const formatList: I18nInstance<TCatalog>['formatList'] = (
    items,
    listOpts,
    overrideLocale
  ) => {
    const loc = normalizeLocale(overrideLocale ?? localeSignal.get());
    const IntlWithList = Intl as unknown as {
      ListFormat?: new (
        locales?: string | string[],
        options?: { type?: 'conjunction' | 'disjunction' | 'unit'; style?: 'long' | 'short' | 'narrow' }
      ) => { format: (list: Iterable<string>) => string };
    };
    if (typeof IntlWithList.ListFormat === 'function') {
      return new IntlWithList.ListFormat(loc, {
        type: listOpts?.type ?? 'conjunction',
        style: listOpts?.style ?? 'long',
      }).format(items);
    }
    return items.join(', ');
  };

  const validateCatalogCompleteness = (): I18nCatalogDiagnostic => {
    const catalogs = catalogsSignal.peek();
    const baseCatalog = hasOwn.call(catalogs, defaultLocale)
      ? catalogs[defaultLocale]
      : {};
    const baseKeys = collectLeafKeys(baseCatalog ?? {});
    const baseSet = new Set(baseKeys);
    const allLocales = Array.from(new Set([...supportedLocales, ...Object.keys(catalogs)])).filter(
      (loc) => Boolean(loc && !UNSAFE_KEYS.has(loc))
    );

    const localesReport: I18nCatalogDiagnostic['locales'] = {};
    for (const loc of allLocales) {
      const locCatalog = hasOwn.call(catalogs, loc) ? catalogs[loc] : {};
      const locKeys = collectLeafKeys(locCatalog ?? {});
      const locSet = new Set(locKeys);
      const missingKeys = baseKeys.filter((k) => !locSet.has(k));
      const extraKeys = locKeys.filter((k) => !baseSet.has(k));
      const presentCount = baseKeys.length - missingKeys.length;
      const coveragePct =
        baseKeys.length > 0 ? Number(((presentCount / baseKeys.length) * 100).toFixed(1)) : 100;
      localesReport[loc] = {
        direction: getLocaleDirection(loc),
        presentKeys: locKeys.length,
        missingKeys,
        extraKeys,
        coveragePct,
      };
    }

    return {
      defaultLocale,
      defaultKeyCount: baseKeys.length,
      locales: localesReport,
      missingLookupCount: totalMissingLookups,
      recentMissingLookups: [...missingLookups],
    };
  };

  return {
    locale: localeSignal,
    direction,
    loadedLocales,
    loadingLocales: computed(() => loadingLocalesSignal.get()),
    supportedLocales,
    defaultLocale,
    setLocale,
    hasKey,
    isLocaleLoaded,
    getDocumentAttributes,
    t,
    tStrict,
    loadLocale,
    preloadLocales,
    mergeMessages,
    formatNumber,
    formatCurrency,
    formatDate,
    formatRelativeTime,
    formatList,
    validateCatalogCompleteness,
  };
}
