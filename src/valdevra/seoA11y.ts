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

function isSafeHttpOrRelativeUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isSafeAbsoluteHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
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
      ? template.replace('%s', rawTitle)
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

export function buildJsonLdScript(schemaObject: Record<string, unknown>): string {
  const safeJson = JSON.stringify(schemaObject)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  return `<script type="application/ld+json">${safeJson}</script>`;
}

export function renderSeoHeadTags(meta: SeoPageMetadata): string {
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
      lines.push(buildJsonLdScript(block));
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
      const clamped = Math.min(1, Math.max(0, Number(entry.priority)));
      parts.push(`    <priority>${clamped.toFixed(1)}</priority>`);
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
    const lines = [`User-agent: ${group.userAgent.replace(/[\r\n]/g, '')}`];
    for (const path of group.allow ?? []) {
      lines.push(`Allow: ${path.replace(/[\r\n]/g, '')}`);
    }
    for (const path of group.disallow ?? []) {
      lines.push(`Disallow: ${path.replace(/[\r\n]/g, '')}`);
    }
    if (group.crawlDelay !== undefined && group.crawlDelay >= 0) {
      lines.push(`Crawl-delay: ${Math.floor(group.crawlDelay)}`);
    }
    blocks.push(lines.join('\n'));
  }

  const trailing: string[] = [];
  if (options.host) {
    trailing.push(`Host: ${options.host.replace(/[\r\n]/g, '')}`);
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
  }

  if (html) {
    const h1Matches = html.match(/<h1\b[^>]*>/gi) ?? [];
    if (h1Matches.length === 0) {
      issues.push({
        level: 'warning',
        code: 'SEO_MISSING_H1',
        message: 'Document markup contains no <h1> primary heading.',
        remediation: 'Include a single semantic <h1> describing the primary topic.',
      });
    } else if (h1Matches.length > 1) {
      issues.push({
        level: 'warning',
        code: 'SEO_MULTIPLE_H1',
        message: `Document contains ${h1Matches.length} <h1> headings.`,
        remediation: 'Prefer a single top-level <h1> and nest sub-sections with <h2>/<h3>.',
      });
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

export function auditAccessibilityHtml(html: string): A11yAuditReport {
  const issues: DiagnosticIssue[] = [];
  const tagRe = /<(\/)?([a-zA-Z][a-zA-Z0-9-]*)([^>]*)>/g;
  const elements: ParsedHtmlElement[] = [];

  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(html)) !== null) {
    const closing = Boolean(m[1]);
    const tag = m[2].toLowerCase();
    const rawAttr = m[3] ?? '';
    const selfClosing = !closing && rawAttr.trim().endsWith('/');
    elements.push({
      tag,
      closing,
      selfClosing,
      attrs: closing ? {} : parseAttributes(rawAttr.replace(/\/$/, '')),
      innerStart: m.index + m[0].length,
      tagEnd: m.index,
      line: lineNumberAt(html, m.index),
    });
  }

  const labelForIds = new Set<string>();
  const seenIds = new Map<string, number>();
  let hasHtmlRoot = false;
  let htmlHasLang = false;
  let hasMainLandmark = false;
  const headingLevels: Array<{ level: number; line: number }> = [];
  let checkedElements = 0;

  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    if (el.closing) continue;
    checkedElements += 1;

    if (typeof el.attrs.id === 'string' && el.attrs.id.trim()) {
      const id = el.attrs.id.trim();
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

    if (el.tag === 'html') {
      hasHtmlRoot = true;
      if (typeof el.attrs.lang === 'string' && el.attrs.lang.trim().length >= 2) {
        htmlHasLang = true;
      }
    }

    if (el.tag === 'main' || el.attrs.role === 'main') {
      hasMainLandmark = true;
    }

    if (el.tag === 'label' && typeof el.attrs.for === 'string' && el.attrs.for.trim()) {
      labelForIds.add(el.attrs.for.trim());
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
      (el.tag === 'div' || el.tag === 'span') &&
      (el.attrs.onclick !== undefined || el.attrs['on-click'] !== undefined) &&
      typeof el.attrs.role !== 'string'
    ) {
      issues.push({
        level: 'error',
        code: 'A11Y_CLICKABLE_NON_SEMANTIC',
        wcag: '4.1.2',
        tag: el.tag,
        line: el.line,
        message: `Interactive <${el.tag} onclick> lacks native semantics.`,
        remediation: 'Replace with a semantic <button type="button"> or <a href>.',
      });
    }

    if (el.tag === 'img') {
      const hasAlt = Object.prototype.hasOwnProperty.call(el.attrs, 'alt');
      const decorative = el.attrs['aria-hidden'] === 'true' || el.attrs.role === 'presentation';
      if (!hasAlt && !decorative) {
        issues.push({
          level: 'error',
          code: 'A11Y_IMG_MISSING_ALT',
          wcag: '1.1.1',
          tag: 'img',
          line: el.line,
          message: '<img> element is missing an alt attribute.',
          remediation: 'Add a descriptive alt="..." text or alt="" if strictly decorative.',
        });
      }
    }

    if (/^h[1-6]$/.test(el.tag)) {
      headingLevels.push({ level: Number(el.tag[1]), line: el.line });
    }

    // Check accessible name for <button> and <a href>
    if (el.tag === 'button' || (el.tag === 'a' && typeof el.attrs.href === 'string')) {
      const hasAriaName =
        (typeof el.attrs['aria-label'] === 'string' && el.attrs['aria-label'].trim().length > 0) ||
        (typeof el.attrs['aria-labelledby'] === 'string' && el.attrs['aria-labelledby'].trim().length > 0) ||
        (typeof el.attrs.title === 'string' && el.attrs.title.trim().length > 0);

      let innerHtml = '';
      if (!el.selfClosing) {
        for (let j = i + 1; j < elements.length; j++) {
          if (elements[j].closing && elements[j].tag === el.tag) {
            innerHtml = html.slice(el.innerStart, elements[j].tagEnd);
            break;
          }
        }
      }
      const textContent = stripTags(innerHtml);
      const imgAltMatch = /<img\b[^>]*\balt\s*=\s*["']([^"']+)["']/i.exec(innerHtml);
      if (!hasAriaName && !textContent && !imgAltMatch?.[1]) {
        issues.push({
          level: 'error',
          code: el.tag === 'button' ? 'A11Y_BUTTON_NAME' : 'A11Y_LINK_NAME',
          wcag: '4.1.2',
          tag: el.tag,
          line: el.line,
          message: `<${el.tag}> control has no accessible text label.`,
          remediation: `Provide visible text inside <${el.tag}> or add aria-label="...".`,
        });
      }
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
        (inputType === 'hidden' || inputType === 'submit' || inputType === 'button' || inputType === 'reset')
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
        if (elements[k].tag === 'label' && !elements[k].closing) {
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
  let active = itemCount > 0 ? Math.min(Math.max(0, initialIndex), itemCount - 1) : 0;

  return {
    getActiveIndex: () => active,
    setActiveIndex: (index: number) => {
      if (itemCount <= 0) return 0;
      active = ((index % itemCount) + itemCount) % itemCount;
      return active;
    },
    onKeyDown: (key: string) => {
      if (itemCount <= 0) return 0;
      if (key === 'ArrowRight' || key === 'ArrowDown') {
        active = (active + 1) % itemCount;
      } else if (key === 'ArrowLeft' || key === 'ArrowUp') {
        active = (active - 1 + itemCount) % itemCount;
      } else if (key === 'Home') {
        active = 0;
      } else if (key === 'End') {
        active = itemCount - 1;
      }
      return active;
    },
    getTabIndex: (index: number): 0 | -1 => (index === active ? 0 : -1),
    reset: () => {
      active = itemCount > 0 ? Math.min(Math.max(0, initialIndex), itemCount - 1) : 0;
      return active;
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
