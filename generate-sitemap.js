import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const blogFilePath = path.join(__dirname, 'src', 'data', 'blog.tsx');
const flagshipBlogFilePath = path.join(__dirname, 'src', 'data', 'flagshipBlogPosts.tsx');
const flagshipExtraFilePath = path.join(__dirname, 'src', 'data', 'flagshipBlogPostsExtra.ts');
const routesFilePath = path.join(__dirname, 'src', 'data', 'routes.ts');
const routingFilePath = path.join(__dirname, 'src', 'lib', 'routing.ts');
const sitemapPath = path.join(__dirname, 'public', 'sitemap.xml');

const blogContent = fs.readFileSync(blogFilePath, 'utf-8');
const flagshipContent = fs.readFileSync(flagshipBlogFilePath, 'utf-8');
const flagshipExtraContent = fs.existsSync(flagshipExtraFilePath)
  ? fs.readFileSync(flagshipExtraFilePath, 'utf-8')
  : '';
const routesContent = fs.readFileSync(routesFilePath, 'utf-8');
const routingContent = fs.readFileSync(routingFilePath, 'utf-8');

const noindexMatch = routingContent.match(/NOINDEX_BLOG_SLUGS\s*=\s*\[([\s\S]*?)\]/);
const noindexBlogSlugs = new Set();
if (noindexMatch) {
  const itemRegex = /['"]([^'"]+)['"]/g;
  let itemMatch;
  while ((itemMatch = itemRegex.exec(noindexMatch[1])) !== null) {
    noindexBlogSlugs.add(itemMatch[1]);
  }
}

const slugRegex = /slug:\s*['"]([^'"]+)['"]/g;
const dateRegex = /date:\s*['"]([^'"]+)['"]/g;
const flagshipPairRegex = /^\s*slug:\s*['"]([^'"]+)['"]\s*,\s*\r?\n\s*date:\s*['"]([^'"]+)['"]/gm;

const routeSlugs = [];
let match;
while ((match = slugRegex.exec(routesContent)) !== null) {
  routeSlugs.push(match[1]);
}

const flagshipArticles = [];
for (const srcText of [flagshipContent, flagshipExtraContent]) {
  while ((match = flagshipPairRegex.exec(srcText)) !== null) {
    flagshipArticles.push({ slug: match[1], date: match[2] });
  }
}

slugRegex.lastIndex = 0;
const legacyBlogSlugs = [];
const legacyBlogDates = [];
while ((match = slugRegex.exec(blogContent)) !== null) {
  legacyBlogSlugs.push(match[1]);
}
while ((match = dateRegex.exec(blogContent)) !== null) {
  legacyBlogDates.push(match[1]);
}

// Pair dates before filtering out noindex stubs so dates stay aligned
const indexedLegacyArticles = legacyBlogSlugs
  .map((slug, idx) => ({ slug, date: legacyBlogDates[idx] || today }))
  .filter((item) => !noindexBlogSlugs.has(item.slug));

const baseUrl = 'https://cyprus-airport-transfer.co';
const today = new Date().toISOString().split('T')[0];

function getGitLastMod(relPaths, fallback = today) {
  try {
    const out = execFileSync(
      'git',
      ['log', '-1', '--format=%cs', '--', ...relPaths],
      { cwd: __dirname, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] }
    ).trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(out) ? out : fallback;
  } catch {
    return fallback;
  }
}

const lastModHome = getGitLastMod([
  'src/components/Hero.tsx',
  'src/components/BookingWidget.tsx',
  'src/components/Destinations.tsx',
  'src/components/Features.tsx',
  'src/components/AirportFaqAndReviews.tsx',
  'src/data/pricing.ts',
  'src/i18n/locales',
]);
const lastModRoutesIndex = getGitLastMod([
  'src/components/RoutesIndexPage.tsx',
  'src/data/routes.ts',
  'src/data/pricing.ts',
]);
const lastModRouteDetail = getGitLastMod([
  'src/components/RouteLandingPage.tsx',
  'src/data/routes.ts',
  'src/data/pricing.ts',
  'src/data/routeDetails',
]);
const lastModHubs = getGitLastMod([
  'src/components/HubLandingPage.tsx',
  'src/data/hubPages.ts',
  'src/data/pricing.ts',
]);
const lastModAbout = getGitLastMod(['src/components/AboutPage.tsx']);
const lastModContact = getGitLastMod(['src/components/ContactPage.tsx']);
const lastModLegal = getGitLastMod(['src/components/LegalPage.tsx']);
const lastModWidget = getGitLastMod([
  'src/components/WidgetBuilderPage.tsx',
  'src/components/EmbedCalculator.tsx',
]);
const lastModBlogIndex = getGitLastMod([
  'src/components/BlogList.tsx',
  'src/data/blog.tsx',
  'src/data/flagshipBlogPosts.tsx',
  'src/data/flagshipBlogPostsExtra.ts',
]);

const CORE_LANGS = ['en', 'ru', 'de', 'pl', 'fr', 'el', 'it'];
const LEGACY_BLOG_LANGS = ['en', 'ru'];

function buildCorePath(subPath, lang) {
  const normalized = subPath === '/' ? '/' : subPath.endsWith('/') ? subPath : `${subPath}/`;
  if (lang === 'en') return normalized;
  if (normalized === '/') return `/${lang}/`;
  return `/${lang}${normalized}`;
}

function buildMultiLangEntries(subPath, langs, lastmod, changefreq, priority) {
  const urls = langs.map((lang) => ({
    lang,
    url: `${baseUrl}${buildCorePath(subPath, lang)}`,
  }));
  const xDefaultUrl = urls.find((u) => u.lang === 'en')?.url || urls[0].url;

  const altLinks =
    urls
      .map((u) => `    <xhtml:link rel="alternate" hreflang="${u.lang}" href="${u.url}" />`)
      .join('\n') + `\n    <xhtml:link rel="alternate" hreflang="x-default" href="${xDefaultUrl}" />`;

  return urls
    .map(
      (u) => `  <url>
    <loc>${u.url}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>${changefreq}</changefreq>
    <priority>${priority}</priority>
${altLinks}
  </url>\n`
    )
    .join('');
}

let sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xhtml="http://www.w3.org/1999/xhtml">
`;

// Homepages (7 core languages)
sitemap += buildMultiLangEntries('/', CORE_LANGS, lastModHome, 'weekly', '1.0');

// Routes Directory Pages (7 core languages)
sitemap += buildMultiLangEntries('/routes', CORE_LANGS, lastModRoutesIndex, 'weekly', '0.9');

// Dedicated Route Landing Pages (7 core languages x 30 routes)
for (const slug of routeSlugs) {
  sitemap += buildMultiLangEntries(`/routes/${slug}`, CORE_LANGS, lastModRouteDetail, 'weekly', '0.9');
}

// Commercial Airport & City Hubs (7 core languages)
sitemap += buildMultiLangEntries('/larnaca-airport-transfer', CORE_LANGS, lastModHubs, 'weekly', '0.95');
sitemap += buildMultiLangEntries('/paphos-airport-transfer', CORE_LANGS, lastModHubs, 'weekly', '0.95');
sitemap += buildMultiLangEntries('/limassol-transfers', CORE_LANGS, lastModHubs, 'weekly', '0.95');

// Dedicated Trust & Legal Pages (7 core languages)
sitemap += buildMultiLangEntries('/about', CORE_LANGS, lastModAbout, 'monthly', '0.8');
sitemap += buildMultiLangEntries('/contact', CORE_LANGS, lastModContact, 'monthly', '0.8');
sitemap += buildMultiLangEntries('/privacy-policy', CORE_LANGS, lastModLegal, 'yearly', '0.4');
sitemap += buildMultiLangEntries('/terms', CORE_LANGS, lastModLegal, 'yearly', '0.4');

// Free Embeddable Calculator Widget Builder (7 core languages)
sitemap += buildMultiLangEntries('/widget', CORE_LANGS, lastModWidget, 'monthly', '0.7');

// Blog Index Pages (all 7 languages)
sitemap += buildMultiLangEntries('/blog', CORE_LANGS, lastModBlogIndex, 'weekly', '0.8');

// Flagship Multilingual SEO Articles (all 7 languages)
for (const article of flagshipArticles) {
  sitemap += buildMultiLangEntries(
    `/blog/${article.slug}`,
    CORE_LANGS,
    article.date || today,
    'weekly',
    '0.8'
  );
}

// Indexed Legacy Blog Articles (EN & RU only)
for (const article of indexedLegacyArticles) {
  sitemap += buildMultiLangEntries(
    `/blog/${article.slug}`,
    LEGACY_BLOG_LANGS,
    article.date,
    'monthly',
    '0.7'
  );
}

sitemap += `</urlset>\n`;

fs.writeFileSync(sitemapPath, sitemap);
const totalCore = (10 + routeSlugs.length) * CORE_LANGS.length;
const totalFlagshipBlog = (1 + flagshipArticles.length) * CORE_LANGS.length;
const totalLegacyBlog = indexedLegacyArticles.length * LEGACY_BLOG_LANGS.length;
console.log(
  `Sitemap generated successfully! (${totalCore} core URLs + ${totalFlagshipBlog} 7-lang blog URLs + ${totalLegacyBlog} EN/RU legacy blog URLs = ${totalCore + totalFlagshipBlog + totalLegacyBlog} total URLs)`
);
