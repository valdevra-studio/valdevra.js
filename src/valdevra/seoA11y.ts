// ---------------------------------------------------------------------------
// Valdevra.js SEO, Metadata, Sitemap, Robots & Accessibility Diagnostics
// Portable across Browser, Edge Workers, and Node.js (0 node:* imports)
// ---------------------------------------------------------------------------

export interface SeoAlternateLink {
  hreflang: string;
  href: string;
}

export interface SeoOpenGraphMeta {
  title?: string;
  description?: string;
  type?: string;
  url?: string;
  image?: string;
  siteName?: string;
  locale?: string;
}

export interface SeoTwitterMeta {
  card?: 'summary' | 'summary_large_image' | 'app' | 'player';
  title?: string;
  description?: string;
  image?: string;
  site?: string;
}

export interface SeoPageMetadata {
  title?: string;
  titleTemplate?: string;
  description?: string;
  canonical?: string;
  keywords?: readonly string[];
  robots?: string;
  themeColor?: string;
  openGraph?: SeoOpenGraphMeta;
  twitter?: SeoTwitterMeta;
  alternates?: readonly SeoAlternateLink[];
  jsonLd?: readonly Record<string, unknown>[];
}

export interface SitemapEntry {
  loc: string;
  lastmod?: string;
  changefreq?: 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never';
  priority?: number;
  alternates?: readonly SeoAlternateLink[];
}

export interface SitemapIndexEntry {
  loc: string;
  lastmod?: string;
}

export interface RobotsRuleGroup {
  userAgent: string;
  allow?: readonly string[];
  disallow?: readonly string[];
  crawlDelay?: number;
}

export interface RobotsTxtOptions {
  rules: readonly RobotsRuleGroup[];
  sitemaps?: readonly string[];
  host?: string;
}

export interface CanonicalUrlOptions {
  stripHash?: boolean;
  stripTrackingParams?: boolean;
  trailingSlash?: 'preserve' | 'strip' | 'ensure';
}

export interface BreadcrumbItemInput {
  name: string;
  url: string;
}

export interface ArticleJsonLdInput {
  headline: string;
  description?: string;
  url?: string;
  image?: string | readonly string[];
  datePublished: string;
  dateModified?: string;
  authorName: string;
  publisherName?: string;
}

export interface OrganizationJsonLdInput {
  name: string;
  url: string;
  logo?: string;
  sameAs?: readonly string[];
}

export interface ProductJsonLdInput {
  name: string;
  description?: string;
  image?: string;
  sku?: string;
  price?: number | string;
  currency?: string;
  availability?: 'InStock' | 'OutOfStock' | 'PreOrder';
}

export interface DiagnosticIssue {
  level: 'error' | 'warning';
  code: string;
  wcag?: string;
  message: string;
  remediation: string;
  tag?: string;
  line?: number;
}

export interface SeoAuditReport {
  passed: boolean;
  score: number;
  errorCount: number;
  warningCount: number;
  issues: DiagnosticIssue[];
}

export interface A11yAuditReport {
  passed: boolean;
  score: number;
  errorCount: number;
  warningCount: number;
  checkedElements: number;
  issues: DiagnosticIssue[];
}

function escapeXmlAndHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const CONTROL_CHAR_GLOBAL_RE = /[\u0000-\u001f\u007f]/g;

function isSafeHttpOrRelativeUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed || CONTROL_CHAR_RE.test(trimmed)) return false;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isSafeAbsoluteHttpUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed || CONTROL_CHAR_RE.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function mergePageMetadata(
  parent: SeoPageMetadata,
  child: SeoPageMetadata
): SeoPageMetadata {
  const rawTitle = child.title ?? parent.title;
  const template = child.titleTemplate ?? parent.titleTemplate;
  const resolvedTitle =
    rawTitle && template && !rawTitle.includes('|') && template.includes('%s')
      ? template.replace('%s', () => rawTitle)
      : rawTitle;

  const keywords = Array.from(
    new Set([...(parent.keywords ?? []), ...(child.keywords ?? [])])
  );

  return {
    ...parent,
    ...child,
    title: resolvedTitle,
    keywords: keywords.length > 0 ? keywords : undefined,
    openGraph:
      parent.openGraph || child.openGraph
        ? { ...(parent.openGraph ?? {}), ...(child.openGraph ?? {}) }
        : undefined,
    twitter:
      parent.twitter || child.twitter
        ? { ...(parent.twitter ?? {}), ...(child.twitter ?? {}) }
        : undefined,
    alternates: child.alternates ?? parent.alternates,
    jsonLd: [...(parent.jsonLd ?? []), ...(child.jsonLd ?? [])],
  };
}

export function buildJsonLdScript(
  schemaObject: Record<string, unknown>,
  options: { nonce?: string } = {}
): string {
  let serialized: string | undefined;
  try {
    serialized = JSON.stringify(schemaObject);
  } catch (err) {
    throw new TypeError(
      `Failed to serialize JSON-LD payload: ${err instanceof Error ? err.message : String(err)}`
    );
  }
  if (serialized === undefined) {
    throw new TypeError('Failed to serialize JSON-LD payload: value is undefined.');
  }
  const safeJson = serialized
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  const nonceAttr = options.nonce ? ` nonce="${escapeXmlAndHtml(options.nonce)}"` : '';
  return `<script type="application/ld+json"${nonceAttr}>${safeJson}</script>`;
}

export function renderSeoHeadTags(
  meta: SeoPageMetadata,
  options: { nonce?: string } = {}
): string {
  const lines: string[] = [];

  if (meta.title) {
    lines.push(`<title>${escapeXmlAndHtml(meta.title)}</title>`);
  }
  if (meta.description) {
    lines.push(
      `<meta name="description" content="${escapeXmlAndHtml(meta.description)}" />`
    );
  }
  if (meta.keywords && meta.keywords.length > 0) {
    lines.push(
      `<meta name="keywords" content="${escapeXmlAndHtml(meta.keywords.join(', '))}" />`
    );
  }
  if (meta.robots) {
    lines.push(`<meta name="robots" content="${escapeXmlAndHtml(meta.robots)}" />`);
  }
  if (meta.themeColor) {
    lines.push(
      `<meta name="theme-color" content="${escapeXmlAndHtml(meta.themeColor)}" />`
    );
  }
  if (meta.canonical && isSafeHttpOrRelativeUrl(meta.canonical)) {
    lines.push(`<link rel="canonical" href="${escapeXmlAndHtml(meta.canonical)}" />`);
  }

  if (meta.alternates) {
    for (const alt of meta.alternates) {
      if (!alt.hreflang || !isSafeHttpOrRelativeUrl(alt.href)) continue;
      lines.push(
        `<link rel="alternate" hreflang="${escapeXmlAndHtml(alt.hreflang)}" href="${escapeXmlAndHtml(alt.href)}" />`
      );
    }
  }

  const ogTitle = meta.openGraph?.title ?? meta.title;
  const ogDesc = meta.openGraph?.description ?? meta.description;
  const ogType = meta.openGraph?.type ?? (meta.openGraph ? 'website' : undefined);
  const ogUrl = meta.openGraph?.url ?? meta.canonical;
  if (ogTitle) {
    lines.push(`<meta property="og:title" content="${escapeXmlAndHtml(ogTitle)}" />`);
  }
  if (ogDesc) {
    lines.push(`<meta property="og:description" content="${escapeXmlAndHtml(ogDesc)}" />`);
  }
  if (ogType) {
    lines.push(`<meta property="og:type" content="${escapeXmlAndHtml(ogType)}" />`);
  }
  if (ogUrl && isSafeHttpOrRelativeUrl(ogUrl)) {
    lines.push(`<meta property="og:url" content="${escapeXmlAndHtml(ogUrl)}" />`);
  }
  if (meta.openGraph?.siteName) {
    lines.push(
      `<meta property="og:site_name" content="${escapeXmlAndHtml(meta.openGraph.siteName)}" />`
    );
  }
  if (meta.openGraph?.locale) {
    lines.push(
      `<meta property="og:locale" content="${escapeXmlAndHtml(meta.openGraph.locale)}" />`
    );
  }
  if (meta.openGraph?.image && isSafeHttpOrRelativeUrl(meta.openGraph.image)) {
    lines.push(
      `<meta property="og:image" content="${escapeXmlAndHtml(meta.openGraph.image)}" />`
    );
  }

  if (meta.twitter) {
    lines.push(
      `<meta name="twitter:card" content="${escapeXmlAndHtml(meta.twitter.card ?? 'summary_large_image')}" />`
    );
    const twTitle = meta.twitter.title ?? ogTitle;
    const twDesc = meta.twitter.description ?? ogDesc;
    const twImg = meta.twitter.image ?? meta.openGraph?.image;
    if (twTitle) {
      lines.push(`<meta name="twitter:title" content="${escapeXmlAndHtml(twTitle)}" />`);
    }
    if (twDesc) {
      lines.push(`<meta name="twitter:description" content="${escapeXmlAndHtml(twDesc)}" />`);
    }
    if (twImg && isSafeHttpOrRelativeUrl(twImg)) {
      lines.push(`<meta name="twitter:image" content="${escapeXmlAndHtml(twImg)}" />`);
    }
    if (meta.twitter.site) {
      lines.push(`<meta name="twitter:site" content="${escapeXmlAndHtml(meta.twitter.site)}" />`);
    }
  }

  if (meta.jsonLd) {
    for (const block of meta.jsonLd) {
      lines.push(buildJsonLdScript(block, options));
    }
  }

  return lines.join('\n');
}

export function generateSitemapXml(entries: readonly SitemapEntry[]): string {
  const hasAlternates = entries.some((e) => e.alternates && e.alternates.length > 0);
  const urlsetOpen = hasAlternates
    ? '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">'
    : '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">';

  const urlsXml: string[] = [];
  for (const entry of entries) {
    if (!isSafeAbsoluteHttpUrl(entry.loc)) {
      throw new Error(`Invalid sitemap URL "${entry.loc}": must use http:// or https://.`);
    }
    const parts = [`    <loc>${escapeXmlAndHtml(entry.loc)}</loc>`];
    if (entry.lastmod) {
      parts.push(`    <lastmod>${escapeXmlAndHtml(entry.lastmod)}</lastmod>`);
    }
    if (entry.changefreq) {
      parts.push(`    <changefreq>${entry.changefreq}</changefreq>`);
    }
    if (entry.priority !== undefined) {
      const numericPriority = Number(entry.priority);
      if (Number.isFinite(numericPriority)) {
        const clamped = Math.min(1, Math.max(0, numericPriority));
        parts.push(`    <priority>${clamped.toFixed(1)}</priority>`);
      }
    }
    if (entry.alternates) {
      for (const alt of entry.alternates) {
        if (!isSafeAbsoluteHttpUrl(alt.href)) continue;
        parts.push(
          `    <xhtml:link rel="alternate" hreflang="${escapeXmlAndHtml(alt.hreflang)}" href="${escapeXmlAndHtml(alt.href)}" />`
        );
      }
    }
    urlsXml.push(`  <url>\n${parts.join('\n')}\n  </url>`);
  }

  return `<?xml version="1.0" encoding="UTF-8"?>\n${urlsetOpen}\n${urlsXml.join('\n')}\n</urlset>`;
}

export function generateRobotsTxt(options: RobotsTxtOptions): string {
  const blocks: string[] = [];

  for (const group of options.rules) {
    const lines = [`User-agent: ${group.userAgent.replace(CONTROL_CHAR_GLOBAL_RE, '')}`];
    for (const path of group.allow ?? []) {
      lines.push(`Allow: ${path.replace(CONTROL_CHAR_GLOBAL_RE, '')}`);
    }
    for (const path of group.disallow ?? []) {
      lines.push(`Disallow: ${path.replace(CONTROL_CHAR_GLOBAL_RE, '')}`);
    }
    if (group.crawlDelay !== undefined && Number.isFinite(group.crawlDelay) && group.crawlDelay >= 0) {
      lines.push(`Crawl-delay: ${Math.floor(group.crawlDelay)}`);
    }
    blocks.push(lines.join('\n'));
  }

  const trailing: string[] = [];
  if (options.host) {
    trailing.push(`Host: ${options.host.replace(CONTROL_CHAR_GLOBAL_RE, '')}`);
  }
  for (const sitemap of options.sitemaps ?? []) {
    if (isSafeAbsoluteHttpUrl(sitemap)) {
      trailing.push(`Sitemap: ${sitemap}`);
    }
  }
  if (trailing.length > 0) {
    blocks.push(trailing.join('\n'));
  }

  return blocks.join('\n\n') + '\n';
}

export function normalizeCanonicalUrl(
  rawUrl: string,
  options: CanonicalUrlOptions = {}
): string {
  const trimmed = rawUrl.trim();
  const isRelative = trimmed.startsWith('/') && !trimmed.startsWith('//');
  const parsed = new URL(trimmed, 'https://valdevra.local');

  if (options.stripHash !== false) {
    parsed.hash = '';
  }

  if (options.stripTrackingParams !== false) {
    const trackingKeys = ['gclid', 'fbclid', 'msclkid', 'mc_cid', 'mc_eid'];
    for (const key of Array.from(parsed.searchParams.keys())) {
      const lower = key.toLowerCase();
      if (lower.startsWith('utm_') || trackingKeys.includes(lower)) {
        parsed.searchParams.delete(key);
      }
    }
  }

  const trailingMode = options.trailingSlash ?? 'preserve';
  if (trailingMode === 'strip' && parsed.pathname.length > 1) {
    parsed.pathname = parsed.pathname.replace(/\/+$/, '') || '/';
  } else if (trailingMode === 'ensure' && !parsed.pathname.endsWith('/')) {
    parsed.pathname = `${parsed.pathname}/`;
  }

  if (isRelative) {
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  }
  return parsed.toString();
}

export function createOrganizationJsonLd(
  input: OrganizationJsonLdInput
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: input.name,
    url: input.url,
    ...(input.logo ? { logo: input.logo } : {}),
    ...(input.sameAs && input.sameAs.length > 0 ? { sameAs: [...input.sameAs] } : {}),
  };
}

export function createBreadcrumbJsonLd(
  items: readonly BreadcrumbItemInput[]
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

export function createArticleJsonLd(
  input: ArticleJsonLdInput
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: input.headline,
    ...(input.description ? { description: input.description } : {}),
    ...(input.url ? { mainEntityOfPage: input.url } : {}),
    ...(input.image ? { image: Array.isArray(input.image) ? [...input.image] : input.image } : {}),
    datePublished: input.datePublished,
    ...(input.dateModified ? { dateModified: input.dateModified } : {}),
    author: {
      '@type': 'Person',
      name: input.authorName,
    },
    ...(input.publisherName
      ? { publisher: { '@type': 'Organization', name: input.publisherName } }
      : {}),
  };
}

export function createProductJsonLd(
  input: ProductJsonLdInput
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: input.name,
    ...(input.description ? { description: input.description } : {}),
    ...(input.image ? { image: input.image } : {}),
    ...(input.sku ? { sku: input.sku } : {}),
    ...(input.price !== undefined
      ? {
          offers: {
            '@type': 'Offer',
            price: String(input.price),
            priceCurrency: input.currency ?? 'USD',
            availability: `https://schema.org/${input.availability ?? 'InStock'}`,
          },
        }
      : {}),
  };
}

export function generateSitemapIndexXml(sitemaps: readonly SitemapIndexEntry[]): string {
  const itemsXml: string[] = [];
  for (const entry of sitemaps) {
    if (!isSafeAbsoluteHttpUrl(entry.loc)) {
      throw new Error(`Invalid sitemap index URL "${entry.loc}": must use http:// or https://.`);
    }
    const parts = [`    <loc>${escapeXmlAndHtml(entry.loc)}</loc>`];
    if (entry.lastmod) {
      parts.push(`    <lastmod>${escapeXmlAndHtml(entry.lastmod)}</lastmod>`);
    }
    itemsXml.push(`  <sitemap>\n${parts.join('\n')}\n  </sitemap>`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${itemsXml.join('\n')}\n</sitemapindex>`;
}

export function auditSeoMetadata(meta: SeoPageMetadata, html?: string): SeoAuditReport {
  const issues: DiagnosticIssue[] = [];

  const title = (meta.title ?? '').trim();
  if (!title) {
    issues.push({
      level: 'error',
      code: 'SEO_MISSING_TITLE',
      message: 'Page metadata is missing a <title>.',
      remediation: 'Provide a descriptive 15-60 character page title.',
    });
  } else if (title.length < 10 || title.length > 65) {
    issues.push({
      level: 'warning',
      code: 'SEO_TITLE_LENGTH',
      message: `Title length is ${title.length} chars (recommended 10-65 chars).`,
      remediation: 'Refine title length so search snippets avoid truncation.',
    });
  }

  const desc = (meta.description ?? '').trim();
  if (!desc) {
    issues.push({
      level: 'error',
      code: 'SEO_MISSING_DESCRIPTION',
      message: 'Page metadata is missing a meta description.',
      remediation: 'Add a 50-160 character meta description summarizing the page.',
    });
  } else if (desc.length < 50 || desc.length > 160) {
    issues.push({
      level: 'warning',
      code: 'SEO_DESCRIPTION_LENGTH',
      message: `Meta description is ${desc.length} chars (recommended 50-160 chars).`,
      remediation: 'Adjust description length between 50 and 160 characters.',
    });
  }

  if (!meta.canonical) {
    issues.push({
      level: 'warning',
      code: 'SEO_MISSING_CANONICAL',
      message: 'Canonical URL is not set.',
      remediation: 'Specify meta.canonical to prevent duplicate indexing across query variants.',
    });
  } else if (!isSafeHttpOrRelativeUrl(meta.canonical)) {
    issues.push({
      level: 'error',
      code: 'SEO_INVALID_CANONICAL',
      message: `Unsafe or invalid canonical URL "${meta.canonical}".`,
      remediation: 'Use an https:// URL or root-relative /path.',
    });
  }

  if (!meta.openGraph?.image) {
    issues.push({
      level: 'warning',
      code: 'SEO_MISSING_OG_IMAGE',
      message: 'Open Graph preview image (og:image) is not configured.',
      remediation: 'Configure openGraph.image for rich social share previews.',
    });
  } else if (!isSafeHttpOrRelativeUrl(meta.openGraph.image)) {
    issues.push({
      level: 'error',
      code: 'SEO_INVALID_OG_IMAGE',
      message: `Unsafe or invalid Open Graph image URL "${meta.openGraph.image}".`,
      remediation: 'Use an https:// URL or root-relative /path for openGraph.image.',
    });
  }

  if (meta.openGraph?.url && !isSafeHttpOrRelativeUrl(meta.openGraph.url)) {
    issues.push({
      level: 'error',
      code: 'SEO_INVALID_OG_URL',
      message: `Unsafe or invalid Open Graph URL "${meta.openGraph.url}".`,
      remediation: 'Use an https:// URL or root-relative /path for openGraph.url.',
    });
  }

  if (meta.twitter?.image && !isSafeHttpOrRelativeUrl(meta.twitter.image)) {
    issues.push({
      level: 'error',
      code: 'SEO_INVALID_TWITTER_IMAGE',
      message: `Unsafe or invalid Twitter card image URL "${meta.twitter.image}".`,
      remediation: 'Use an https:// URL or root-relative /path for twitter.image.',
    });
  }

  if (html) {
    const parsedTags = tokenizeHtmlElements(html);
    const h1Count = parsedTags.filter((t) => !t.closing && t.tag === 'h1').length;
    if (h1Count === 0) {
      issues.push({
        level: 'warning',
        code: 'SEO_MISSING_H1',
        message: 'Document markup contains no <h1> primary heading.',
        remediation: 'Include a single semantic <h1> describing the primary topic.',
      });
    } else if (h1Count > 1) {
      issues.push({
        level: 'warning',
        code: 'SEO_MULTIPLE_H1',
        message: `Document contains ${h1Count} <h1> headings.`,
        remediation: 'Prefer a single top-level <h1> and nest sub-sections with <h2>/<h3>.',
      });
    }

    const titleTags = parsedTags.filter((t) => !t.closing && t.tag === 'title').length;
    if (titleTags > 1) {
      issues.push({
        level: 'warning',
        code: 'SEO_DUPLICATE_TITLE',
        message: `HTML contains ${titleTags} <title> tags.`,
        remediation: 'Emit only a single <title> element in <head>.',
      });
    }

    const metaDescTags = parsedTags.filter(
      (t) =>
        !t.closing &&
        t.tag === 'meta' &&
        typeof t.attrs.name === 'string' &&
        t.attrs.name.toLowerCase() === 'description'
    ).length;
    if (metaDescTags > 1) {
      issues.push({
        level: 'warning',
        code: 'SEO_DUPLICATE_DESCRIPTION',
        message: `HTML contains ${metaDescTags} <meta name="description"> tags.`,
        remediation: 'Deduplicate meta descriptions using mergePageMetadata().',
      });
    }

    const robotsMeta = parsedTags.find(
      (t) =>
        !t.closing &&
        t.tag === 'meta' &&
        typeof t.attrs.name === 'string' &&
        t.attrs.name.toLowerCase() === 'robots' &&
        typeof t.attrs.content === 'string' &&
        /\bnoindex\b/i.test(t.attrs.content)
    );
    if (robotsMeta) {
      issues.push({
        level: 'warning',
        code: 'SEO_NOINDEX_DIRECTIVE',
        message: 'Document contains a robots "noindex" directive.',
        remediation: 'Ensure "noindex" is intentional before deploying indexable landing pages.',
      });
    }

    for (const tok of parsedTags) {
      if (
        tok.closing ||
        tok.tag !== 'script' ||
        typeof tok.attrs.type !== 'string' ||
        tok.attrs.type.toLowerCase() !== 'application/ld+json'
      ) {
        continue;
      }
      const closeMatch = /<\s*\/\s*script\s*>/i.exec(html.slice(tok.innerStart));
      if (!closeMatch) {
        issues.push({
          level: 'error',
          code: 'SEO_INVALID_JSON_LD',
          tag: 'script',
          line: tok.line,
          message: 'Unclosed <script type="application/ld+json"> structured data block.',
          remediation: 'Close the JSON-LD script block cleanly with </script>.',
        });
        continue;
      }
      const rawJson = html.slice(tok.innerStart, tok.innerStart + closeMatch.index).trim();
      let validJsonLd = false;
      if (rawJson.length > 0) {
        try {
          const parsed = JSON.parse(rawJson) as unknown;
          if (parsed !== null && typeof parsed === 'object') {
            validJsonLd = true;
          }
        } catch {
          validJsonLd = false;
        }
      }
      if (!validJsonLd) {
        issues.push({
          level: 'error',
          code: 'SEO_INVALID_JSON_LD',
          tag: 'script',
          line: tok.line,
          message: 'Malformed or empty JSON-LD inside <script type="application/ld+json">.',
          remediation: 'Emit valid JSON-LD via buildJsonLdScript() containing a JSON object or array.',
        });
      }
    }
  }

  const errorCount = issues.filter((i) => i.level === 'error').length;
  const warningCount = issues.filter((i) => i.level === 'warning').length;
  const score = Math.max(0, 100 - errorCount * 25 - warningCount * 10);

  return {
    passed: errorCount === 0,
    score,
    errorCount,
    warningCount,
    issues,
  };
}

function unescapeBasicHtmlEntities(value: string): string {
  return value
    .replace(/&quot;|&#34;/g, '"')
    .replace(/&#39;|&#x27;/gi, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

export function extractSeoMetadataFromHtml(html: string): SeoPageMetadata {
  const tokens = tokenizeHtmlElements(html);
  const meta: SeoPageMetadata = {};
  const openGraph: SeoOpenGraphMeta = {};
  const twitter: SeoTwitterMeta = {};
  const alternates: SeoAlternateLink[] = [];
  const jsonLd: Record<string, unknown>[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.closing) continue;

    if (tok.tag === 'title' && meta.title === undefined) {
      for (let j = i + 1; j < tokens.length; j++) {
        if (tokens[j].closing && tokens[j].tag === 'title') {
          const rawTitle = html.slice(tok.innerStart, tokens[j].tagEnd);
          const clean = unescapeBasicHtmlEntities(stripTags(rawTitle));
          if (clean) meta.title = clean;
          break;
        }
      }
      continue;
    }

    if (tok.tag === 'meta') {
      const contentRaw = typeof tok.attrs.content === 'string' ? tok.attrs.content : undefined;
      if (contentRaw === undefined) continue;
      const content = unescapeBasicHtmlEntities(contentRaw).trim();
      const nameAttr = typeof tok.attrs.name === 'string' ? tok.attrs.name.toLowerCase() : '';
      const propAttr = typeof tok.attrs.property === 'string' ? tok.attrs.property.toLowerCase() : '';

      if (nameAttr === 'description' && meta.description === undefined) meta.description = content;
      else if (nameAttr === 'robots' && meta.robots === undefined) meta.robots = content;
      else if (nameAttr === 'theme-color' && meta.themeColor === undefined) meta.themeColor = content;
      else if (nameAttr === 'keywords' && meta.keywords === undefined && content) {
        meta.keywords = content.split(',').map((k) => k.trim()).filter(Boolean);
      } else if (propAttr === 'og:title' && openGraph.title === undefined) openGraph.title = content;
      else if (propAttr === 'og:description' && openGraph.description === undefined) openGraph.description = content;
      else if (propAttr === 'og:type' && openGraph.type === undefined) openGraph.type = content;
      else if (propAttr === 'og:url' && openGraph.url === undefined) openGraph.url = content;
      else if (propAttr === 'og:image' && openGraph.image === undefined) openGraph.image = content;
      else if (propAttr === 'og:site_name' && openGraph.siteName === undefined) openGraph.siteName = content;
      else if (propAttr === 'og:locale' && openGraph.locale === undefined) openGraph.locale = content;
      else if (nameAttr === 'twitter:card' && twitter.card === undefined) {
        if (content === 'summary' || content === 'summary_large_image' || content === 'app' || content === 'player') {
          twitter.card = content;
        }
      } else if (nameAttr === 'twitter:title' && twitter.title === undefined) twitter.title = content;
      else if (nameAttr === 'twitter:description' && twitter.description === undefined) twitter.description = content;
      else if (nameAttr === 'twitter:image' && twitter.image === undefined) twitter.image = content;
      else if (nameAttr === 'twitter:site' && twitter.site === undefined) twitter.site = content;
      continue;
    }

    if (tok.tag === 'link') {
      const rel = typeof tok.attrs.rel === 'string' ? tok.attrs.rel.toLowerCase().split(/\s+/) : [];
      const href = typeof tok.attrs.href === 'string' ? unescapeBasicHtmlEntities(tok.attrs.href).trim() : '';
      if (!href) continue;
      if (rel.includes('canonical') && meta.canonical === undefined) {
        meta.canonical = href;
      } else if (rel.includes('alternate') && typeof tok.attrs.hreflang === 'string') {
        alternates.push({ hreflang: tok.attrs.hreflang.trim(), href });
      }
      continue;
    }

    if (
      tok.tag === 'script' &&
      typeof tok.attrs.type === 'string' &&
      tok.attrs.type.toLowerCase() === 'application/ld+json'
    ) {
      const closeMatch = /<\s*\/\s*script\s*>/i.exec(html.slice(tok.innerStart));
      if (closeMatch && closeMatch.index > 0) {
        const rawJson = html.slice(tok.innerStart, tok.innerStart + closeMatch.index).trim();
        try {
          const parsed = JSON.parse(rawJson) as unknown;
          if (Array.isArray(parsed)) {
            for (const entry of parsed) {
              if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
                jsonLd.push(entry as Record<string, unknown>);
              }
            }
          } else if (parsed && typeof parsed === 'object') {
            jsonLd.push(parsed as Record<string, unknown>);
          }
        } catch {
          // Ignore malformed JSON-LD during static extraction
        }
      }
    }
  }

  if (Object.keys(openGraph).length > 0) meta.openGraph = openGraph;
  if (Object.keys(twitter).length > 0) meta.twitter = twitter;
  if (alternates.length > 0) meta.alternates = alternates;
  if (jsonLd.length > 0) meta.jsonLd = jsonLd;
  return meta;
}

// ---------------------------------------------------------------------------
// Accessibility (WCAG) Static HTML Scanner & Roving Focus Primitives
// ---------------------------------------------------------------------------

interface ParsedHtmlElement {
  tag: string;
  closing: boolean;
  selfClosing: boolean;
  attrs: Record<string, string | true>;
  innerStart: number;
  tagEnd: number;
  line: number;
}

function lineNumberAt(source: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < source.length; i++) {
    if (source.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

function parseAttributes(attrText: string): Record<string, string | true> {
  const attrs: Record<string, string | true> = {};
  const re = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(attrText)) !== null) {
    const name = m[1].toLowerCase();
    const val = m[2] ?? m[3] ?? m[4];
    attrs[name] = val !== undefined ? val : true;
  }
  return attrs;
}

function stripTags(rawHtml: string): string {
  return rawHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

const RTL_LANG_PREFIXES = new Set([
  'ar', 'dv', 'fa', 'he', 'iw', 'ku', 'ps', 'sd', 'ug', 'ur', 'yi',
]);

function tokenizeHtmlElements(html: string): ParsedHtmlElement[] {
  const elements: ParsedHtmlElement[] = [];
  const len = html.length;
  let i = 0;

  while (i < len) {
    const lt = html.indexOf('<', i);
    if (lt === -1) break;

    if (html.startsWith('<!--', lt)) {
      const commentEnd = html.indexOf('-->', lt + 4);
      i = commentEnd === -1 ? len : commentEnd + 3;
      continue;
    }

    const nextCh = html[lt + 1] ?? '';
    if (nextCh === '!' || nextCh === '?') {
      const declEnd = html.indexOf('>', lt + 2);
      i = declEnd === -1 ? len : declEnd + 1;
      continue;
    }

    let cursor = lt + 1;
    let closing = false;
    if (html[cursor] === '/') {
      closing = true;
      cursor++;
    }

    const nameMatch = /^([a-zA-Z][a-zA-Z0-9-]*)/.exec(html.slice(cursor));
    if (!nameMatch) {
      i = lt + 1;
      continue;
    }
    const tag = nameMatch[1].toLowerCase();
    cursor += nameMatch[1].length;

    // Scan to closing '>' while honoring quoted attributes (e.g. title="1 > 0")
    let quote: string | null = null;
    while (cursor < len) {
      const ch = html[cursor];
      if (quote) {
        if (ch === quote) quote = null;
        cursor++;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        cursor++;
        continue;
      }
      if (ch === '>') break;
      cursor++;
    }
    if (cursor >= len) break;

    const rawAttr = html.slice(lt + 1 + (closing ? 1 : 0) + nameMatch[1].length, cursor);
    const selfClosing = !closing && rawAttr.trim().endsWith('/');
    const tagCloseEnd = cursor + 1;

    elements.push({
      tag,
      closing,
      selfClosing,
      attrs: closing ? {} : parseAttributes(rawAttr.replace(/\/$/, '')),
      innerStart: tagCloseEnd,
      tagEnd: lt,
      line: lineNumberAt(html, lt),
    });

    if (!closing && !selfClosing && (tag === 'script' || tag === 'style')) {
      const closeRe = new RegExp(`<\\s*/\\s*${tag}\\s*>`, 'i');
      const rest = html.slice(tagCloseEnd);
      const match = closeRe.exec(rest);
      i = match ? tagCloseEnd + match.index + match[0].length : len;
      continue;
    }

    i = tagCloseEnd;
  }

  return elements;
}

const NAMED_CSS_COLORS: Record<string, readonly [number, number, number, number]> = {
  transparent: [0, 0, 0, 0],
  black: [0, 0, 0, 1],
  white: [255, 255, 255, 1],
  red: [255, 0, 0, 1],
  green: [0, 128, 0, 1],
  lime: [0, 255, 0, 1],
  blue: [0, 0, 255, 1],
  navy: [0, 0, 128, 1],
  teal: [0, 128, 128, 1],
  aqua: [0, 255, 255, 1],
  cyan: [0, 255, 255, 1],
  yellow: [255, 255, 0, 1],
  orange: [255, 165, 0, 1],
  purple: [128, 0, 128, 1],
  magenta: [255, 0, 255, 1],
  fuchsia: [255, 0, 255, 1],
  maroon: [128, 0, 0, 1],
  olive: [128, 128, 0, 1],
  silver: [192, 192, 192, 1],
  gray: [128, 128, 128, 1],
  grey: [128, 128, 128, 1],
  slategray: [112, 128, 144, 1],
  lightslategray: [119, 136, 153, 1],
  rebeccapurple: [102, 51, 153, 1],
  aliceblue: [240, 248, 255, 1],
  whitesmoke: [245, 245, 245, 1],
};

interface RgbaColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

function clampByte(n: number): number {
  return Math.min(255, Math.max(0, Math.round(n)));
}

function parseCssColor(raw: string): RgbaColor | null {
  const clean = raw.replace(/!important\s*$/i, '').trim().toLowerCase();
  if (!clean) return null;

  const named = NAMED_CSS_COLORS[clean];
  if (named) {
    return { r: named[0], g: named[1], b: named[2], a: named[3] };
  }

  if (clean.startsWith('#')) {
    const hex = clean.slice(1);
    if (/^[0-9a-f]{3}$/.test(hex) || /^[0-9a-f]{4}$/.test(hex)) {
      const r = Number.parseInt(hex[0] + hex[0], 16);
      const g = Number.parseInt(hex[1] + hex[1], 16);
      const b = Number.parseInt(hex[2] + hex[2], 16);
      const a = hex.length === 4 ? Number.parseInt(hex[3] + hex[3], 16) / 255 : 1;
      return { r, g, b, a };
    }
    if (/^[0-9a-f]{6}$/.test(hex) || /^[0-9a-f]{8}$/.test(hex)) {
      const r = Number.parseInt(hex.slice(0, 2), 16);
      const g = Number.parseInt(hex.slice(2, 4), 16);
      const b = Number.parseInt(hex.slice(4, 6), 16);
      const a = hex.length === 8 ? Number.parseInt(hex.slice(6, 8), 16) / 255 : 1;
      return { r, g, b, a };
    }
    return null;
  }

  const rgbMatch = /^rgba?\(\s*([^)]+)\s*\)$/.exec(clean);
  if (rgbMatch) {
    const body = rgbMatch[1].trim();
    const slashParts = body.split('/');
    if (slashParts.length > 2) return null;
    const rgbTokens = slashParts[0]
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean);
    if (rgbTokens.length !== 3 && !(slashParts.length === 1 && rgbTokens.length === 4)) {
      return null;
    }
    const parseChannel = (token: string): number | null => {
      if (token.endsWith('%')) {
        const pct = Number(token.slice(0, -1));
        return Number.isFinite(pct) ? clampByte((pct / 100) * 255) : null;
      }
      const num = Number(token);
      return Number.isFinite(num) ? clampByte(num) : null;
    };
    const r = parseChannel(rgbTokens[0]);
    const g = parseChannel(rgbTokens[1]);
    const b = parseChannel(rgbTokens[2]);
    if (r === null || g === null || b === null) return null;

    let a = 1;
    const alphaRaw = slashParts.length === 2 ? slashParts[1].trim() : rgbTokens[3];
    if (alphaRaw !== undefined) {
      if (alphaRaw.endsWith('%')) {
        const pct = Number(alphaRaw.slice(0, -1));
        if (!Number.isFinite(pct)) return null;
        a = Math.min(1, Math.max(0, pct / 100));
      } else {
        const num = Number(alphaRaw);
        if (!Number.isFinite(num)) return null;
        a = Math.min(1, Math.max(0, num));
      }
    }
    return { r, g, b, a };
  }

  return null;
}

function relativeLuminance(color: { r: number; g: number; b: number }): number {
  const linear = (channel: number): number => {
    const srgb = channel / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(color.r) + 0.7152 * linear(color.g) + 0.0722 * linear(color.b);
}

export function computeContrastRatio(foreground: string, background: string): number | null {
  const fg = parseCssColor(foreground);
  const bg = parseCssColor(background);
  if (!fg || !bg || bg.a < 1) return null;

  const composited =
    fg.a < 1
      ? {
          r: fg.r * fg.a + bg.r * (1 - fg.a),
          g: fg.g * fg.a + bg.g * (1 - fg.a),
          b: fg.b * fg.a + bg.b * (1 - fg.a),
        }
      : fg;

  const l1 = relativeLuminance(composited);
  const l2 = relativeLuminance(bg);
  const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  return Number(ratio.toFixed(2));
}

function parseInlineDeclarations(styleText: string): Record<string, string> {
  const decls: Record<string, string> = {};
  for (const part of styleText.split(';')) {
    const colon = part.indexOf(':');
    if (colon <= 0) continue;
    const prop = part.slice(0, colon).trim().toLowerCase();
    const val = part.slice(colon + 1).trim();
    if (prop && val) decls[prop] = val;
  }
  return decls;
}

function isLargeInlineText(decls: Record<string, string>): boolean {
  const sizeRaw = decls['font-size']?.replace(/!important\s*$/i, '').trim().toLowerCase();
  if (!sizeRaw) return false;
  let px = Number.NaN;
  if (sizeRaw.endsWith('px')) px = Number.parseFloat(sizeRaw.slice(0, -2));
  else if (sizeRaw.endsWith('pt')) px = Number.parseFloat(sizeRaw.slice(0, -2)) * (96 / 72);
  else if (sizeRaw.endsWith('rem') || sizeRaw.endsWith('em')) {
    px = Number.parseFloat(sizeRaw) * 16;
  }
  if (!Number.isFinite(px)) return false;
  if (px >= 24) return true;

  const weightRaw = decls['font-weight']?.replace(/!important\s*$/i, '').trim().toLowerCase() ?? '';
  const weightNum = weightRaw === 'bold' || weightRaw === 'bolder' ? 700 : Number(weightRaw);
  const isBold = Number.isFinite(weightNum) && weightNum >= 700;
  return isBold && px >= 18.66;
}

const GENERIC_LINK_LABELS = new Set([
  'click here',
  'here',
  'read more',
  'learn more',
  'more',
  'more info',
  'link',
  'this link',
]);

const INTERACTIVE_ARIA_ROLES = new Set([
  'button',
  'link',
  'menuitem',
  'tab',
  'checkbox',
  'radio',
  'switch',
]);

function getElementInnerHtml(
  html: string,
  elements: ReturnType<typeof tokenizeHtmlElements>,
  startIndex: number
): string {
  const el = elements[startIndex];
  if (!el || el.selfClosing) return '';
  let depth = 1;
  for (let j = startIndex + 1; j < elements.length; j++) {
    if (elements[j].tag === el.tag) {
      if (elements[j].closing) depth -= 1;
      else if (!elements[j].selfClosing) depth += 1;
      if (depth === 0) {
        return html.slice(el.innerStart, elements[j].tagEnd);
      }
    }
  }
  return '';
}

export function auditAccessibilityHtml(html: string): A11yAuditReport {
  const issues: DiagnosticIssue[] = [];
  const elements = tokenizeHtmlElements(html);

  const labelForIds = new Set<string>();
  const labelForEntries: Array<{ id: string; line: number }> = [];
  const inPageLinks: Array<{ targetId: string; line: number }> = [];
  const allElementIds = new Set<string>();
  const ariaRefChecks: Array<{ refIds: string[]; tag: string; line: number; attr: string }> = [];
  const seenIds = new Map<string, number>();
  let hasHtmlRoot = false;
  let htmlHasLang = false;
  let htmlLangVal = '';
  let htmlDirVal = '';
  let hasMainLandmark = false;
  let mainLandmarkCount = 0;
  const navLandmarks: Array<{ tag: string; line: number; hasName: boolean }> = [];
  const headingLevels: Array<{ level: number; line: number }> = [];
  let checkedElements = 0;

  const VOID_HTML_TAGS = new Set([
    'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr',
  ]);
  const openTagStack: Array<{ tag: string; ariaHidden: boolean; interactiveContainer: boolean }> = [];

  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    if (el.closing) {
      for (let s = openTagStack.length - 1; s >= 0; s--) {
        if (openTagStack[s].tag === el.tag) {
          openTagStack.length = s;
          break;
        }
      }
      continue;
    }
    checkedElements += 1;

    const insideAriaHidden =
      el.attrs['aria-hidden'] === 'true' || openTagStack.some((node) => node.ariaHidden);
    const insideInteractiveContainer = openTagStack.some((node) => node.interactiveContainer);
    const elRoleLower = typeof el.attrs.role === 'string' ? el.attrs.role.trim().toLowerCase() : '';
    const isInteractiveContainer =
      el.tag === 'button' ||
      (el.tag === 'a' && typeof el.attrs.href === 'string') ||
      elRoleLower === 'option' ||
      elRoleLower === 'tab' ||
      elRoleLower === 'menuitem';

    if (!el.selfClosing && !VOID_HTML_TAGS.has(el.tag)) {
      openTagStack.push({
        tag: el.tag,
        ariaHidden: el.attrs['aria-hidden'] === 'true',
        interactiveContainer: isInteractiveContainer,
      });
    }

    if (typeof el.attrs.id === 'string' && el.attrs.id.trim()) {
      const id = el.attrs.id.trim();
      allElementIds.add(id);
      const count = (seenIds.get(id) ?? 0) + 1;
      seenIds.set(id, count);
      if (count === 2) {
        issues.push({
          level: 'error',
          code: 'A11Y_DUPLICATE_ID',
          wcag: '4.1.1',
          tag: el.tag,
          line: el.line,
          message: `Duplicate element id="${id}" detected.`,
          remediation: 'Ensure every id attribute in the rendered document is unique.',
        });
      }
    }

    for (const refAttr of ['aria-labelledby', 'aria-describedby', 'aria-activedescendant'] as const) {
      const refVal = el.attrs[refAttr];
      if (typeof refVal === 'string' && refVal.trim()) {
        ariaRefChecks.push({
          refIds: refVal.trim().split(/\s+/).filter(Boolean),
          tag: el.tag,
          line: el.line,
          attr: refAttr,
        });
      }
    }

    if (el.tag === 'html') {
      hasHtmlRoot = true;
      if (typeof el.attrs.lang === 'string' && el.attrs.lang.trim().length >= 2) {
        htmlHasLang = true;
        htmlLangVal = el.attrs.lang.trim().toLowerCase();
      }
      if (typeof el.attrs.dir === 'string') {
        htmlDirVal = el.attrs.dir.trim().toLowerCase();
      }
    }

    if (
      el.tag === 'meta' &&
      typeof el.attrs.name === 'string' &&
      el.attrs.name.toLowerCase() === 'viewport' &&
      typeof el.attrs.content === 'string'
    ) {
      const vp = el.attrs.content.toLowerCase();
      const maxScaleMatch = /maximum-scale\s*=\s*([0-9.]+)/.exec(vp);
      const lockedScale = maxScaleMatch ? Number(maxScaleMatch[1]) < 2 : false;
      if (/user-scalable\s*=\s*(?:no|0)/.test(vp) || lockedScale) {
        issues.push({
          level: 'error',
          code: 'A11Y_VIEWPORT_ZOOM_LOCK',
          wcag: '1.4.4',
          tag: 'meta',
          line: el.line,
          message: 'Viewport meta tag disables pinch-to-zoom (user-scalable=no or maximum-scale < 2).',
          remediation: 'Remove user-scalable=no and allow zooming up to at least 200%.',
        });
      }
    }

    if (
      el.tag === 'meta' &&
      typeof el.attrs['http-equiv'] === 'string' &&
      el.attrs['http-equiv'].trim().toLowerCase() === 'refresh'
    ) {
      issues.push({
        level: 'error',
        code: 'A11Y_META_REFRESH',
        wcag: '2.2.1',
        tag: 'meta',
        line: el.line,
        message: 'Document uses <meta http-equiv="refresh"> auto-refresh or redirect.',
        remediation: 'Remove automatic meta refresh or use server-side HTTP redirects with user control.',
      });
    }

    if (el.tag === 'main' || el.attrs.role === 'main') {
      hasMainLandmark = true;
      if (
        el.attrs['aria-hidden'] !== 'true' &&
        !Object.prototype.hasOwnProperty.call(el.attrs, 'hidden')
      ) {
        mainLandmarkCount += 1;
      }
    }

    if (
      (el.tag === 'nav' || el.attrs.role === 'navigation') &&
      el.attrs['aria-hidden'] !== 'true' &&
      el.attrs.role !== 'presentation' &&
      el.attrs.role !== 'none'
    ) {
      const hasNavName =
        (typeof el.attrs['aria-label'] === 'string' && el.attrs['aria-label'].trim().length > 0) ||
        (typeof el.attrs['aria-labelledby'] === 'string' && el.attrs['aria-labelledby'].trim().length > 0) ||
        (typeof el.attrs.title === 'string' && el.attrs.title.trim().length > 0);
      navLandmarks.push({ tag: el.tag, line: el.line, hasName: hasNavName });
    }

    if (el.tag === 'label' && typeof el.attrs.for === 'string' && el.attrs.for.trim()) {
      const targetForId = el.attrs.for.trim();
      labelForIds.add(targetForId);
      labelForEntries.push({ id: targetForId, line: el.line });
    }

    if (typeof el.attrs.tabindex === 'string') {
      const parsedTab = Number(el.attrs.tabindex);
      if (Number.isFinite(parsedTab) && parsedTab > 0) {
        issues.push({
          level: 'warning',
          code: 'A11Y_POSITIVE_TABINDEX',
          wcag: '2.4.3',
          tag: el.tag,
          line: el.line,
          message: `Element <${el.tag}> uses tabindex="${parsedTab}" (> 0).`,
          remediation: 'Use tabindex="0" or native DOM order instead of positive tabindex values.',
        });
      }
    }

    if (
      !insideAriaHidden &&
      !Object.prototype.hasOwnProperty.call(el.attrs, 'hidden') &&
      Object.prototype.hasOwnProperty.call(el.attrs, 'autofocus')
    ) {
      issues.push({
        level: 'warning',
        code: 'A11Y_AUTOFOCUS',
        wcag: '2.4.3',
        tag: el.tag,
        line: el.line,
        message: `Element <${el.tag}> uses autofocus, which can disorient keyboard and screen-reader users on load.`,
        remediation: 'Remove autofocus or trigger focus intentionally after an explicit user interaction.',
      });
    }

    if (
      !insideAriaHidden &&
      !Object.prototype.hasOwnProperty.call(el.attrs, 'hidden') &&
      typeof el.attrs.style === 'string' &&
      el.attrs.style.includes(':')
    ) {
      const decls = parseInlineDeclarations(el.attrs.style);
      const displayVal = decls.display?.toLowerCase();
      const visibilityVal = decls.visibility?.toLowerCase();
      if (displayVal !== 'none' && visibilityVal !== 'hidden') {
        const fgColor = decls.color;
        const bgColor = decls['background-color'] ?? decls.background;
        if (fgColor && bgColor) {
          const ratio = computeContrastRatio(fgColor, bgColor);
          const minRatio = isLargeInlineText(decls) ? 3.0 : 4.5;
          if (ratio !== null && ratio < minRatio) {
            issues.push({
              level: 'error',
              code: 'A11Y_LOW_CONTRAST',
              wcag: '1.4.3',
              tag: el.tag,
              line: el.line,
              message: `Inline style contrast ratio on <${el.tag}> is ${ratio}:1 (${fgColor} on ${bgColor}), below WCAG AA ${minRatio}:1.`,
              remediation: `Adjust foreground color or background so contrast reaches at least ${minRatio}:1.`,
            });
          }
        }
      }
    }

    const isNativelyFocusable =
      el.tag === 'button' ||
      (el.tag === 'a' && typeof el.attrs.href === 'string') ||
      ((el.tag === 'input' || el.tag === 'select' || el.tag === 'textarea') &&
        (typeof el.attrs.type !== 'string' || el.attrs.type.toLowerCase() !== 'hidden')) ||
      el.attrs.tabindex === '0';
    if (insideAriaHidden && isNativelyFocusable && el.attrs.tabindex !== '-1') {
      issues.push({
        level: 'error',
        code: 'A11Y_ARIA_HIDDEN_FOCUSABLE',
        wcag: '4.1.2',
        tag: el.tag,
        line: el.line,
        message: `Focusable <${el.tag}> is exposed inside aria-hidden="true".`,
        remediation: 'Remove aria-hidden="true" from focusable controls/ancestors or add tabindex="-1".',
      });
    }

    if (
      insideInteractiveContainer &&
      (isInteractiveContainer ||
        ((el.tag === 'input' || el.tag === 'select' || el.tag === 'textarea') &&
          (typeof el.attrs.type !== 'string' || el.attrs.type.toLowerCase() !== 'hidden'))) &&
      el.attrs['aria-hidden'] !== 'true'
    ) {
      issues.push({
        level: 'error',
        code: 'A11Y_NESTED_INTERACTIVE',
        wcag: '4.1.2',
        tag: el.tag,
        line: el.line,
        message: `Interactive <${el.tag}> is nested inside another interactive control (<button> or <a href>).`,
        remediation: 'Keep interactive buttons, links, and inputs as siblings rather than nesting them.',
      });
    }

    if (
      (el.tag === 'div' || el.tag === 'span') &&
      (el.attrs.onclick !== undefined || el.attrs['on-click'] !== undefined)
    ) {
      if (typeof el.attrs.role !== 'string') {
        issues.push({
          level: 'error',
          code: 'A11Y_CLICKABLE_NON_SEMANTIC',
          wcag: '4.1.2',
          tag: el.tag,
          line: el.line,
          message: `Interactive <${el.tag} onclick> lacks native semantics.`,
          remediation: 'Replace with a semantic <button type="button"> or <a href>.',
        });
      } else if (el.attrs.tabindex === undefined) {
        issues.push({
          level: 'warning',
          code: 'A11Y_CLICKABLE_NO_TABINDEX',
          wcag: '2.1.1',
          tag: el.tag,
          line: el.line,
          message: `Interactive <${el.tag} role="${String(el.attrs.role)}"> is missing tabindex="0".`,
          remediation: 'Prefer native <button> or add tabindex="0" and keyboard Enter/Space handlers.',
        });
      }
    }

    if (el.tag === 'fieldset' && !el.selfClosing) {
      let hasLegend = false;
      let depth = 1;
      for (let j = i + 1; j < elements.length; j++) {
        if (elements[j].tag === 'fieldset') {
          if (elements[j].closing) depth -= 1;
          else if (!elements[j].selfClosing) depth += 1;
          if (depth === 0) break;
        } else if (depth === 1 && !elements[j].closing && elements[j].tag === 'legend') {
          hasLegend = true;
          break;
        }
      }
      if (!hasLegend) {
        issues.push({
          level: 'warning',
          code: 'A11Y_FIELDSET_MISSING_LEGEND',
          wcag: '1.3.1',
          tag: 'fieldset',
          line: el.line,
          message: '<fieldset> is missing a descriptive <legend> element.',
          remediation: 'Add a <legend> as the first child of <fieldset>.',
        });
      }
    }

    if (
      (el.tag === 'dialog' || el.attrs.role === 'dialog' || el.attrs.role === 'alertdialog') &&
      el.attrs['aria-hidden'] !== 'true'
    ) {
      const hasDialogName =
        (typeof el.attrs['aria-label'] === 'string' && el.attrs['aria-label'].trim().length > 0) ||
        (typeof el.attrs['aria-labelledby'] === 'string' && el.attrs['aria-labelledby'].trim().length > 0) ||
        (typeof el.attrs.title === 'string' && el.attrs.title.trim().length > 0);
      if (!hasDialogName) {
        issues.push({
          level: 'error',
          code: 'A11Y_DIALOG_NAME',
          wcag: '4.1.2',
          tag: el.tag,
          line: el.line,
          message: `<${el.tag}> dialog container lacks an accessible name.`,
          remediation: 'Add aria-label="..." or aria-labelledby="..." pointing to the dialog title.',
        });
      }
    }

    if (
      el.tag === 'table' &&
      !el.selfClosing &&
      el.attrs.role !== 'presentation' &&
      el.attrs.role !== 'none' &&
      el.attrs['aria-hidden'] !== 'true'
    ) {
      const hasAriaTableName =
        (typeof el.attrs['aria-label'] === 'string' && el.attrs['aria-label'].trim().length > 0) ||
        (typeof el.attrs['aria-labelledby'] === 'string' && el.attrs['aria-labelledby'].trim().length > 0) ||
        (typeof el.attrs.title === 'string' && el.attrs.title.trim().length > 0);
      let hasCaption = false;
      if (!hasAriaTableName) {
        let depth = 1;
        for (let j = i + 1; j < elements.length; j++) {
          if (elements[j].tag === 'table') {
            if (elements[j].closing) depth -= 1;
            else if (!elements[j].selfClosing) depth += 1;
            if (depth === 0) break;
          } else if (depth === 1 && !elements[j].closing && elements[j].tag === 'caption') {
            const capEnd = elements.findIndex(
              (candidate, idx) => idx > j && candidate.closing && candidate.tag === 'caption'
            );
            const capText =
              capEnd > j ? stripTags(html.slice(elements[j].innerStart, elements[capEnd].tagEnd)) : '';
            if (capText.length > 0) {
              hasCaption = true;
              break;
            }
          }
        }
      }
      if (!hasAriaTableName && !hasCaption) {
        issues.push({
          level: 'warning',
          code: 'A11Y_TABLE_NAME',
          wcag: '1.3.1',
          tag: 'table',
          line: el.line,
          message: '<table> element has no accessible <caption> or aria-label.',
          remediation: 'Add a descriptive <caption> inside <table> or set aria-label="..." / aria-labelledby="...".',
        });
      }
    }

    if (el.tag === 'th' && el.attrs['aria-hidden'] !== 'true') {
      const scopeVal = typeof el.attrs.scope === 'string' ? el.attrs.scope.trim().toLowerCase() : '';
      const validScope =
        scopeVal === 'col' || scopeVal === 'row' || scopeVal === 'colgroup' || scopeVal === 'rowgroup';
      const hasExplicitId = typeof el.attrs.id === 'string' && el.attrs.id.trim().length > 0;
      const insideLayoutTable = openTagStack.some((node) => node.tag === 'table' && node.ariaHidden);
      if (!validScope && !hasExplicitId && !insideLayoutTable) {
        issues.push({
          level: 'warning',
          code: 'A11Y_TH_SCOPE',
          wcag: '1.3.1',
          tag: 'th',
          line: el.line,
          message: '<th> header cell is missing a scope attribute (col/row).',
          remediation: 'Add scope="col" or scope="row" to associate headers cleanly with data cells.',
        });
      }
    }

    const isImageInput =
      el.tag === 'input' &&
      typeof el.attrs.type === 'string' &&
      el.attrs.type.trim().toLowerCase() === 'image';
    if (el.tag === 'img' || isImageInput) {
      const hasAlt = isImageInput
        ? (typeof el.attrs.alt === 'string' && el.attrs.alt.trim().length > 0) ||
          (typeof el.attrs['aria-label'] === 'string' && el.attrs['aria-label'].trim().length > 0) ||
          (typeof el.attrs['aria-labelledby'] === 'string' && el.attrs['aria-labelledby'].trim().length > 0) ||
          (typeof el.attrs.title === 'string' && el.attrs.title.trim().length > 0)
        : Object.prototype.hasOwnProperty.call(el.attrs, 'alt');
      const decorative =
        el.attrs['aria-hidden'] === 'true' ||
        (!isImageInput && el.attrs.role === 'presentation');
      if (!hasAlt && !decorative) {
        issues.push({
          level: 'error',
          code: 'A11Y_IMG_MISSING_ALT',
          wcag: '1.1.1',
          tag: el.tag,
          line: el.line,
          message: isImageInput
            ? '<input type="image"> button is missing an alt attribute or accessible label.'
            : '<img> element is missing an alt attribute.',
          remediation: isImageInput
            ? 'Add a descriptive alt="..." (or aria-label="...") to <input type="image">.'
            : 'Add a descriptive alt="..." text or alt="" if strictly decorative.',
        });
      }
    }

    if (
      el.tag === 'iframe' &&
      el.attrs['aria-hidden'] !== 'true' &&
      el.attrs.role !== 'presentation' &&
      el.attrs.role !== 'none' &&
      !Object.prototype.hasOwnProperty.call(el.attrs, 'hidden')
    ) {
      const hasFrameTitle =
        (typeof el.attrs.title === 'string' && el.attrs.title.trim().length > 0) ||
        (typeof el.attrs['aria-label'] === 'string' && el.attrs['aria-label'].trim().length > 0) ||
        (typeof el.attrs['aria-labelledby'] === 'string' && el.attrs['aria-labelledby'].trim().length > 0);
      if (!hasFrameTitle) {
        issues.push({
          level: 'error',
          code: 'A11Y_IFRAME_TITLE',
          wcag: '2.4.1',
          tag: 'iframe',
          line: el.line,
          message: '<iframe> element is missing an accessible title or aria-label.',
          remediation: 'Add a descriptive title="..." attribute or aria-label="..." to the <iframe>.',
        });
      }
    }

    if (el.tag === 'marquee' || el.tag === 'blink') {
      issues.push({
        level: 'error',
        code: 'A11Y_MARQUEE_BLINK',
        wcag: '2.2.2',
        tag: el.tag,
        line: el.line,
        message: `Deprecated <${el.tag}> element causes continuous motion/blinking without pause control.`,
        remediation: `Remove <${el.tag}> and use static typography or prefers-reduced-motion-respecting transitions.`,
      });
    }

    if (
      el.attrs.role === 'img' &&
      el.tag !== 'img' &&
      el.attrs['aria-hidden'] !== 'true'
    ) {
      const hasRoleImgName =
        (typeof el.attrs['aria-label'] === 'string' && el.attrs['aria-label'].trim().length > 0) ||
        (typeof el.attrs['aria-labelledby'] === 'string' && el.attrs['aria-labelledby'].trim().length > 0) ||
        (typeof el.attrs.title === 'string' && el.attrs.title.trim().length > 0);
      if (!hasRoleImgName) {
        issues.push({
          level: 'error',
          code: 'A11Y_ROLE_IMG_ALT',
          wcag: '1.1.1',
          tag: el.tag,
          line: el.line,
          message: `<${el.tag} role="img"> has no accessible alternative text.`,
          remediation: 'Add aria-label="..." / aria-labelledby="..." or aria-hidden="true" if decorative.',
        });
      }
    }

    if (
      el.attrs.role === 'tabpanel' &&
      el.attrs['aria-hidden'] !== 'true'
    ) {
      const hasTabpanelName =
        (typeof el.attrs['aria-label'] === 'string' && el.attrs['aria-label'].trim().length > 0) ||
        (typeof el.attrs['aria-labelledby'] === 'string' && el.attrs['aria-labelledby'].trim().length > 0) ||
        (typeof el.attrs.title === 'string' && el.attrs.title.trim().length > 0);
      if (!hasTabpanelName) {
        issues.push({
          level: 'warning',
          code: 'A11Y_TABPANEL_LABEL',
          wcag: '4.1.2',
          tag: el.tag,
          line: el.line,
          message: 'Element with role="tabpanel" is missing aria-labelledby or aria-label.',
          remediation: 'Associate each tabpanel with its controlling tab via aria-labelledby="..." or aria-label="...".',
        });
      }
    }

    if (
      elRoleLower === 'combobox' &&
      el.attrs['aria-hidden'] !== 'true' &&
      !Object.prototype.hasOwnProperty.call(el.attrs, 'hidden')
    ) {
      const hasExpanded =
        el.attrs['aria-expanded'] === 'true' || el.attrs['aria-expanded'] === 'false';
      const hasControls =
        typeof el.attrs['aria-controls'] === 'string' && el.attrs['aria-controls'].trim().length > 0;
      if (!hasExpanded || !hasControls) {
        issues.push({
          level: 'error',
          code: 'A11Y_COMBOBOX_ATTRS',
          wcag: '4.1.2',
          tag: el.tag,
          line: el.line,
          message: `<${el.tag} role="combobox"> is missing required ${
            !hasExpanded && !hasControls
              ? 'aria-expanded and aria-controls'
              : !hasExpanded
              ? 'aria-expanded ("true" | "false")'
              : 'aria-controls'
          } attribute(s).`,
          remediation:
            'Add aria-expanded="true"|"false" and aria-controls="<listbox-id>" to elements with role="combobox".',
        });
      }
    }

    if (/^h[1-6]$/.test(el.tag)) {
      headingLevels.push({ level: Number(el.tag[1]), line: el.line });
      if (
        el.attrs['aria-hidden'] !== 'true' &&
        el.attrs.role !== 'presentation' &&
        el.attrs.role !== 'none'
      ) {
        const hasHeadingAria =
          (typeof el.attrs['aria-label'] === 'string' && el.attrs['aria-label'].trim().length > 0) ||
          (typeof el.attrs['aria-labelledby'] === 'string' && el.attrs['aria-labelledby'].trim().length > 0) ||
          (typeof el.attrs.title === 'string' && el.attrs.title.trim().length > 0);
        const headingInner = getElementInnerHtml(html, elements, i);
        const headingText = stripTags(headingInner);
        const headingImgAlt = /<img\b[^>]*\balt\s*=\s*["']([^"']+)["']/i.exec(headingInner);
        if (!hasHeadingAria && !headingText && !headingImgAlt?.[1]) {
          issues.push({
            level: 'warning',
            code: 'A11Y_EMPTY_HEADING',
            wcag: '1.3.1',
            tag: el.tag,
            line: el.line,
            message: `<${el.tag}> heading element has no visible or accessible text content.`,
            remediation: 'Provide descriptive heading text inside <h1-h6> or remove empty heading elements.',
          });
        }
      }
    }

    // Track in-page skip/hash links and check accessible name for <button>, <a href>, and interactive ARIA roles
    const roleLower = typeof el.attrs.role === 'string' ? el.attrs.role.trim().toLowerCase() : '';
    const isNativeActionControl = el.tag === 'button' || (el.tag === 'a' && typeof el.attrs.href === 'string');
    if (el.tag === 'a' && typeof el.attrs.href === 'string') {
      const trimmedHref = el.attrs.href.trim();
      if (trimmedHref.startsWith('#') && trimmedHref.length > 1) {
        inPageLinks.push({ targetId: trimmedHref.slice(1), line: el.line });
      }
    }
    const isCustomInteractiveRole =
      !isNativeActionControl &&
      el.tag !== 'input' &&
      el.tag !== 'select' &&
      el.tag !== 'textarea' &&
      INTERACTIVE_ARIA_ROLES.has(roleLower) &&
      el.attrs['aria-hidden'] !== 'true' &&
      !Object.prototype.hasOwnProperty.call(el.attrs, 'hidden');

    if (isNativeActionControl || isCustomInteractiveRole) {
      const hasAriaName =
        (typeof el.attrs['aria-label'] === 'string' && el.attrs['aria-label'].trim().length > 0) ||
        (typeof el.attrs['aria-labelledby'] === 'string' && el.attrs['aria-labelledby'].trim().length > 0) ||
        (typeof el.attrs.title === 'string' && el.attrs.title.trim().length > 0);

      const innerHtml = getElementInnerHtml(html, elements, i);
      const textContent = stripTags(innerHtml);
      const imgAltMatch = /<img\b[^>]*\balt\s*=\s*["']([^"']+)["']/i.exec(innerHtml);
      if (!hasAriaName && !textContent && !imgAltMatch?.[1]) {
        issues.push({
          level: 'error',
          code: isCustomInteractiveRole
            ? 'A11Y_ROLE_INTERACTIVE_NAME'
            : el.tag === 'button'
            ? 'A11Y_BUTTON_NAME'
            : 'A11Y_LINK_NAME',
          wcag: '4.1.2',
          tag: el.tag,
          line: el.line,
          message: isCustomInteractiveRole
            ? `<${el.tag} role="${roleLower}"> control has no accessible name.`
            : `<${el.tag}> control has no accessible text label.`,
          remediation: isCustomInteractiveRole
            ? `Provide visible text inside <${el.tag} role="${roleLower}"> or add aria-label="..." / aria-labelledby="...".`
            : `Provide visible text inside <${el.tag}> or add aria-label="...".`,
        });
      } else if (
        el.tag === 'a' &&
        !hasAriaName &&
        textContent &&
        GENERIC_LINK_LABELS.has(textContent.toLowerCase())
      ) {
        issues.push({
          level: 'warning',
          code: 'A11Y_GENERIC_LINK_TEXT',
          wcag: '2.4.4',
          tag: 'a',
          line: el.line,
          message: `Link text "${textContent}" is too generic out of context.`,
          remediation: 'Use descriptive link text explaining the destination or set a specific aria-label="...".',
        });
      }
    }
  }

  for (const check of ariaRefChecks) {
    for (const refId of check.refIds) {
      if (!allElementIds.has(refId)) {
        issues.push({
          level: 'warning',
          code: 'A11Y_BROKEN_ARIA_REF',
          wcag: '1.3.1',
          tag: check.tag,
          line: check.line,
          message: `${check.attr}="${refId}" references a missing element id.`,
          remediation: `Ensure an element with id="${refId}" exists in the rendered document.`,
        });
      }
    }
  }

  for (const link of inPageLinks) {
    if (!allElementIds.has(link.targetId)) {
      issues.push({
        level: 'warning',
        code: 'A11Y_BROKEN_SKIP_LINK',
        wcag: '2.4.1',
        tag: 'a',
        line: link.line,
        message: `In-page anchor href="#${link.targetId}" targets a missing element id.`,
        remediation: `Ensure a target element with id="${link.targetId}" (e.g., <main id="${link.targetId}">) exists.`,
      });
    }
  }

  for (const lbl of labelForEntries) {
    if (!allElementIds.has(lbl.id)) {
      issues.push({
        level: 'warning',
        code: 'A11Y_ORPHAN_LABEL_FOR',
        wcag: '1.3.1',
        tag: 'label',
        line: lbl.line,
        message: `<label for="${lbl.id}"> does not match any element id in the document.`,
        remediation: `Ensure the associated form control carries id="${lbl.id}".`,
      });
    }
  }

  // Second pass for form controls (so <label for="..."> collected anywhere in document matches)
  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    if (el.closing) continue;
    if (el.tag === 'input' || el.tag === 'select' || el.tag === 'textarea') {
      const inputType = typeof el.attrs.type === 'string' ? el.attrs.type.toLowerCase() : 'text';
      if (
        el.tag === 'input' &&
        (inputType === 'hidden' ||
          inputType === 'submit' ||
          inputType === 'button' ||
          inputType === 'reset' ||
          inputType === 'image')
      ) {
        continue;
      }
      const id = typeof el.attrs.id === 'string' ? el.attrs.id.trim() : '';
      const hasExplicitLabel =
        (id && labelForIds.has(id)) ||
        (typeof el.attrs['aria-label'] === 'string' && el.attrs['aria-label'].trim().length > 0) ||
        (typeof el.attrs['aria-labelledby'] === 'string' && el.attrs['aria-labelledby'].trim().length > 0) ||
        (typeof el.attrs.title === 'string' && el.attrs.title.trim().length > 0);

      // Also check immediate ancestor <label>
      let wrappedInLabel = false;
      for (let k = i - 1; k >= 0; k--) {
        if (elements[k].tag === 'label' && !elements[k].closing && !elements[k].selfClosing) {
          wrappedInLabel = true;
          break;
        }
        if (elements[k].tag === 'label' && elements[k].closing) {
          break;
        }
      }

      if (!hasExplicitLabel && !wrappedInLabel) {
        issues.push({
          level: 'error',
          code: 'A11Y_FORM_LABEL',
          wcag: '1.3.1',
          tag: el.tag,
          line: el.line,
          message: `Form control <${el.tag}> has no associated <label> or aria-label.`,
          remediation: 'Associate a <label for="..."> element or set aria-label="...".',
        });
      }
    }
  }

  for (let i = 1; i < headingLevels.length; i++) {
    const prev = headingLevels[i - 1];
    const cur = headingLevels[i];
    if (cur.level - prev.level > 1) {
      issues.push({
        level: 'warning',
        code: 'A11Y_HEADING_ORDER',
        wcag: '1.3.1',
        tag: `h${cur.level}`,
        line: cur.line,
        message: `Heading level jumped from <h${prev.level}> to <h${cur.level}>.`,
        remediation: `Use <h${prev.level + 1}> sequentially without skipping heading levels.`,
      });
    }
  }

  if (hasHtmlRoot && !htmlHasLang) {
    issues.push({
      level: 'error',
      code: 'A11Y_HTML_LANG',
      wcag: '3.1.1',
      tag: 'html',
      line: 1,
      message: 'Root <html> element is missing a valid lang attribute.',
      remediation: 'Set <html lang="en"> (or active i18n locale) and matching dir.',
    });
  } else if (hasHtmlRoot && htmlLangVal) {
    const primaryLang = htmlLangVal.split('-')[0];
    if (RTL_LANG_PREFIXES.has(primaryLang) && htmlDirVal !== 'rtl') {
      issues.push({
        level: 'warning',
        code: 'A11Y_RTL_DIR_MISSING',
        wcag: '1.3.2',
        tag: 'html',
        line: 1,
        message: `Root <html lang="${htmlLangVal}"> uses an RTL language without dir="rtl".`,
        remediation: 'Set dir="rtl" from i18n.getDocumentAttributes() on the root <html> element.',
      });
    }
  }

  if (hasHtmlRoot && !headingLevels.some((h) => h.level === 1)) {
    issues.push({
      level: 'warning',
      code: 'A11Y_MISSING_H1',
      wcag: '2.4.6',
      tag: 'h1',
      message: 'Document contains no top-level <h1> heading.',
      remediation: 'Include one primary <h1> heading describing the rendered page.',
    });
  }

  if (hasHtmlRoot && !hasMainLandmark) {
    issues.push({
      level: 'warning',
      code: 'A11Y_LANDMARK_MAIN',
      wcag: '2.4.1',
      tag: 'main',
      message: 'Document has no <main> landmark region.',
      remediation: 'Wrap primary page content in a single <main> landmark element.',
    });
  } else if (mainLandmarkCount > 1) {
    issues.push({
      level: 'warning',
      code: 'A11Y_DUPLICATE_MAIN',
      wcag: '1.3.1',
      tag: 'main',
      message: `Document defines ${mainLandmarkCount} visible <main> landmarks; expected at most one.`,
      remediation: 'Keep a single visible <main> landmark per rendered page.',
    });
  }

  if (navLandmarks.length > 1) {
    for (const nav of navLandmarks) {
      if (!nav.hasName) {
        issues.push({
          level: 'warning',
          code: 'A11Y_NAV_LABEL',
          wcag: '1.3.1',
          tag: nav.tag,
          line: nav.line,
          message: 'Multiple navigation landmarks exist without a distinguishing aria-label or aria-labelledby.',
          remediation: 'Add a unique aria-label="..." to distinguish each <nav> landmark.',
        });
      }
    }
  }

  const errorCount = issues.filter((i) => i.level === 'error').length;
  const warningCount = issues.filter((i) => i.level === 'warning').length;
  const score = Math.max(0, 100 - errorCount * 20 - warningCount * 8);

  return {
    passed: errorCount === 0,
    score,
    errorCount,
    warningCount,
    checkedElements,
    issues,
  };
}

export function createRovingTabindex(itemCount: number, initialIndex = 0) {
  const count = Number.isFinite(itemCount) && itemCount > 0 ? Math.floor(itemCount) : 0;
  const clampInitial = () =>
    count > 0 && Number.isFinite(initialIndex)
      ? Math.min(Math.max(0, Math.floor(initialIndex)), count - 1)
      : 0;
  let active = clampInitial();
  return {
    getActiveIndex: () => active,
    setActiveIndex: (index: number) => {
      if (count <= 0) return 0;
      if (!Number.isFinite(index)) return active;
      active = ((Math.floor(index) % count) + count) % count;
      return active;
    },
    onKeyDown: (key: string) => {
      if (count <= 0) return 0;
      if (key === 'ArrowRight' || key === 'ArrowDown') {
        active = (active + 1) % count;
      } else if (key === 'ArrowLeft' || key === 'ArrowUp') {
        active = (active - 1 + count) % count;
      } else if (key === 'Home') {
        active = 0;
      } else if (key === 'End') {
        active = count - 1;
      }
      return active;
    },
    getTabIndex: (index: number): 0 | -1 => (index === active ? 0 : -1),
    reset: () => {
      active = clampInitial();
      return active;
    },
  };
}

export interface FocusTrapOptions {
  initialId?: string;
  restoreTargetId?: string;
  onEscape?: () => void;
}

export function createFocusTrap(
  focusableIds: readonly string[],
  options: FocusTrapOptions = {}
) {
  const ids = focusableIds.filter(Boolean);
  let active = true;
  let activeIdx = options.initialId ? Math.max(0, ids.indexOf(options.initialId)) : 0;

  return {
    isActive: () => active,
    getActiveId: () => (ids.length > 0 ? ids[activeIdx] : undefined),
    setActiveId: (id: string) => {
      const idx = ids.indexOf(id);
      if (idx >= 0) activeIdx = idx;
      return ids[activeIdx];
    },
    handleKeyDown: (key: string, shiftKey = false): {
      nextId?: string;
      escaped: boolean;
      wrapped: boolean;
    } => {
      if (!active) return { nextId: undefined, escaped: false, wrapped: false };
      if (key === 'Escape') {
        active = false;
        options.onEscape?.();
        return { nextId: options.restoreTargetId, escaped: true, wrapped: false };
      }
      if (key !== 'Tab' || ids.length === 0) {
        return { nextId: ids[activeIdx], escaped: false, wrapped: false };
      }
      let wrapped = false;
      if (shiftKey) {
        if (activeIdx === 0) {
          activeIdx = ids.length - 1;
          wrapped = true;
        } else {
          activeIdx -= 1;
        }
      } else if (activeIdx === ids.length - 1) {
        activeIdx = 0;
        wrapped = true;
      } else {
        activeIdx += 1;
      }
      return { nextId: ids[activeIdx], escaped: false, wrapped };
    },
    deactivate: () => {
      active = false;
      return options.restoreTargetId;
    },
  };
}

export function formatAriaLiveRegion(
  message: string,
  politeness: 'polite' | 'assertive' = 'polite'
): {
  role: 'status' | 'alert';
  'aria-live': 'polite' | 'assertive';
  'aria-atomic': 'true';
  text: string;
} {
  return {
    role: politeness === 'assertive' ? 'alert' : 'status',
    'aria-live': politeness,
    'aria-atomic': 'true',
    text: message,
  };
}
