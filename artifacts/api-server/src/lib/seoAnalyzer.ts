import https from "node:https";
import http from "node:http";
import zlib from "node:zlib";

export interface SeoCheck {
  id: string;
  category: "critical" | "important" | "good";
  status: "pass" | "warning" | "fail";
  label: string;
  value: string | null;
  recommendation: string;
  impact: "high" | "medium" | "low";
}

export interface SeoResult {
  url: string;
  score: number;
  grade: "A" | "B" | "C" | "D" | "F";
  fetchedAt: string;
  checks: SeoCheck[];
  keywords: { word: string; count: number; density: string }[];
  topKeywordsMissing: string[];
  summary: { passed: number; warnings: number; failed: number };
}

// ── Fetch HTML from a URL (bypasses SSL) ─────────────────────────────────────
async function fetchHtml(url: string): Promise<{ html: string; statusCode: number; error?: string }> {
  return new Promise((resolve) => {
    function doReq(currentUrl: string, redirectsLeft: number) {
      let parsed: URL;
      try { parsed = new URL(currentUrl); } catch {
        resolve({ html: "", statusCode: 0, error: "Invalid URL" });
        return;
      }
      const isHttps = parsed.protocol === "https:";
      const mod = isHttps ? https : http;
      const req = mod.request(
        {
          hostname: parsed.hostname,
          port: parsed.port || (isHttps ? 443 : 80),
          path: parsed.pathname + parsed.search,
          method: "GET",
          headers: {
            "User-Agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
            "Accept": "text/html,application/xhtml+xml,*/*;q=0.8",
            "Accept-Encoding": "gzip, deflate, br",
          },
          timeout: 15000,
          rejectUnauthorized: false,
        },
        (res) => {
          const sc = res.statusCode ?? 0;
          if ([301, 302, 303, 307, 308].includes(sc) && res.headers.location && redirectsLeft > 0) {
            req.destroy();
            doReq(new URL(res.headers.location, currentUrl).toString(), redirectsLeft - 1);
            return;
          }
          const chunks: Buffer[] = [];
          let stream: NodeJS.ReadableStream = res;
          const enc = res.headers["content-encoding"] ?? "";
          try {
            if (enc === "gzip") stream = res.pipe(zlib.createGunzip());
            else if (enc === "deflate") stream = res.pipe(zlib.createInflate());
            else if (enc === "br") stream = res.pipe(zlib.createBrotliDecompress());
          } catch { stream = res; }
          stream.on("data", (c: Buffer) => chunks.push(c));
          stream.on("end", () => resolve({ html: Buffer.concat(chunks).toString("utf8"), statusCode: sc }));
          stream.on("error", (e) => resolve({ html: "", statusCode: sc, error: e.message }));
        }
      );
      req.on("timeout", () => { req.destroy(); resolve({ html: "", statusCode: 0, error: "Timeout" }); });
      req.on("error", (e) => resolve({ html: "", statusCode: 0, error: e.message }));
      req.end();
    }
    doReq(url, 5);
  });
}

async function checkUrl(url: string): Promise<{ ok: boolean; statusCode: number }> {
  return new Promise((resolve) => {
    const doReq = (u: string, left: number) => {
      let parsed: URL;
      try { parsed = new URL(u); } catch { resolve({ ok: false, statusCode: 0 }); return; }
      const isHttps = parsed.protocol === "https:";
      const mod = isHttps ? https : http;
      const req = mod.request(
        { hostname: parsed.hostname, port: parsed.port || (isHttps ? 443 : 80), path: parsed.pathname + parsed.search, method: "HEAD", timeout: 8000, rejectUnauthorized: false },
        (res) => {
          const sc = res.statusCode ?? 0;
          if ([301, 302, 303, 307, 308].includes(sc) && res.headers.location && left > 0) {
            req.destroy(); doReq(new URL(res.headers.location, u).toString(), left - 1); return;
          }
          resolve({ ok: sc >= 200 && sc < 400, statusCode: sc });
        }
      );
      req.on("timeout", () => { req.destroy(); resolve({ ok: false, statusCode: 0 }); });
      req.on("error", () => resolve({ ok: false, statusCode: 0 }));
      req.end();
    };
    doReq(url, 3);
  });
}

// ── HTML parsing helpers ──────────────────────────────────────────────────────
function getTag(html: string, tag: string): string | null {
  const m = html.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return m ? m[1].trim() : null;
}

function getAttr(html: string, tag: string, attr: string): string | null {
  const re = new RegExp(`<${tag}[^>]*\\s${attr}=["']([^"']*)["'][^>]*>`, "i");
  const m = html.match(re);
  return m ? m[1].trim() : null;
}

function getMeta(html: string, name: string): string | null {
  const patterns = [
    new RegExp(`<meta[^>]+name=["']${name}["'][^>]+content=["']([^"']*)["']`, "i"),
    new RegExp(`<meta[^>]+content=["']([^"']*)[^>]+name=["']${name}["']`, "i"),
  ];
  for (const p of patterns) {
    const m = html.match(p);
    if (m) return m[1].trim();
  }
  return null;
}

function getOg(html: string, prop: string): string | null {
  const patterns = [
    new RegExp(`<meta[^>]+property=["']og:${prop}["'][^>]+content=["']([^"']*)["']`, "i"),
    new RegExp(`<meta[^>]+content=["']([^"']*)[^>]+property=["']og:${prop}["']`, "i"),
  ];
  for (const p of patterns) {
    const m = html.match(p);
    if (m) return m[1].trim();
  }
  return null;
}

function countTags(html: string, tag: string): number {
  return (html.match(new RegExp(`<${tag}[\\s>]`, "gi")) ?? []).length;
}

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function getKeywordDensity(text: string, topN = 20): { word: string; count: number; density: string }[] {
  const words = text.toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 3);

  const STOPWORDS = new Set(["that", "this", "with", "have", "from", "they", "will", "been", "more", "when", "were", "also", "into", "your", "their", "which", "there", "about", "some", "than", "then", "would", "could", "what", "like", "these", "those", "only", "just"]);

  const freq: Record<string, number> = {};
  words.forEach((w) => { if (!STOPWORDS.has(w)) freq[w] = (freq[w] ?? 0) + 1; });

  const total = words.length || 1;
  return Object.entries(freq)
    .sort((a, b) => b[1] - a[1])
    .slice(0, topN)
    .map(([word, count]) => ({ word, count, density: `${((count / total) * 100).toFixed(2)}%` }));
}

// ── Main Analyzer ─────────────────────────────────────────────────────────────
export async function analyzeSeo(url: string, targetKeywords: string[] = []): Promise<SeoResult> {
  const checks: SeoCheck[] = [];

  // 1. Fetch the page
  const { html, statusCode, error: fetchError } = await fetchHtml(url);
  const baseUrl = url.replace(/\/$/, "");
  const parsedUrl = new URL(url);

  // Check HTTPS
  checks.push({
    id: "https",
    category: "critical",
    status: parsedUrl.protocol === "https:" ? "pass" : "fail",
    label: "HTTPS / Secure Connection",
    value: parsedUrl.protocol === "https:" ? "Secure ✓" : "HTTP (not secure)",
    recommendation: parsedUrl.protocol === "https:"
      ? "Great — your site uses HTTPS."
      : "Switch to HTTPS. Google gives a small ranking boost to secure sites, and Chrome shows 'Not Secure' warnings for HTTP.",
    impact: "high",
  });

  if (!html || statusCode === 0) {
    checks.push({
      id: "fetch",
      category: "critical",
      status: "fail",
      label: "Page Reachable",
      value: fetchError ?? "Could not connect",
      recommendation: "Your site could not be fetched. Make sure it's publicly accessible and not blocking crawlers.",
      impact: "high",
    });
    return buildResult(url, checks, [], targetKeywords);
  }

  // 2. Title tag
  const title = getTag(html, "title");
  const titleLen = title?.length ?? 0;
  const titleHasKeyword = targetKeywords.some((k) => title?.toLowerCase().includes(k.toLowerCase()));
  checks.push({
    id: "title",
    category: "critical",
    status: !title ? "fail" : (titleLen < 30 || titleLen > 65) ? "warning" : "pass",
    label: "Title Tag",
    value: title ?? null,
    recommendation: !title
      ? 'Add a <title> tag immediately. This is the most important on-page SEO factor. Example: "<title>SPHN Online - Official Site</title>"'
      : titleLen < 30
        ? `Title is too short (${titleLen} chars). Ideal is 50–60 characters. Add your main keyword and brand name.`
        : titleLen > 65
          ? `Title is too long (${titleLen} chars). Google cuts it off at ~60. Shorten it.`
          : "Title length is good.",
    impact: "high",
  });

  if (title && !titleHasKeyword && targetKeywords.length > 0) {
    checks.push({
      id: "title-keyword",
      category: "critical",
      status: "fail",
      label: "Keyword in Title Tag",
      value: `Keywords "${targetKeywords.join(", ")}" not found in title`,
      recommendation: `Put your main keyword in the title tag. Example: "<title>SPHN Online | ${title}</title>"`,
      impact: "high",
    });
  } else if (title && titleHasKeyword) {
    checks.push({
      id: "title-keyword",
      category: "critical",
      status: "pass",
      label: "Keyword in Title Tag",
      value: "Keyword found ✓",
      recommendation: "Your target keyword appears in the title — good for Google rankings.",
      impact: "high",
    });
  }

  // 3. Meta description
  const metaDesc = getMeta(html, "description");
  const metaLen = metaDesc?.length ?? 0;
  const metaHasKeyword = targetKeywords.some((k) => metaDesc?.toLowerCase().includes(k.toLowerCase()));
  checks.push({
    id: "meta-description",
    category: "important",
    status: !metaDesc ? "fail" : (metaLen < 50 || metaLen > 165) ? "warning" : "pass",
    label: "Meta Description",
    value: metaDesc ?? null,
    recommendation: !metaDesc
      ? 'Add a meta description. It appears in Google results and affects click-through rate. Example: <meta name="description" content="SPHN Online — fast, reliable service. Visit sphn.online today.">'
      : metaLen > 165
        ? `Too long (${metaLen} chars). Google cuts at ~160. Shorten it.`
        : metaLen < 50
          ? `Too short (${metaLen} chars). Write 150–160 characters with your keyword and a call-to-action.`
          : "Meta description length is good.",
    impact: "high",
  });

  if (metaDesc && !metaHasKeyword && targetKeywords.length > 0) {
    checks.push({
      id: "meta-keyword",
      category: "important",
      status: "warning",
      label: "Keyword in Meta Description",
      value: "Keyword missing from description",
      recommendation: `Add your keyword to the meta description. Google bolds matching keywords in search results, increasing click-through rate.`,
      impact: "medium",
    });
  }

  // 4. H1 tag
  const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const h1Text = h1Match ? stripTags(h1Match[1]).trim() : null;
  const h1Count = countTags(html, "h1");
  const h1HasKeyword = targetKeywords.some((k) => h1Text?.toLowerCase().includes(k.toLowerCase()));
  checks.push({
    id: "h1",
    category: "critical",
    status: !h1Text ? "fail" : h1Count > 1 ? "warning" : "pass",
    label: "H1 Heading",
    value: h1Text ? `"${h1Text}" (${h1Count} found)` : null,
    recommendation: !h1Text
      ? 'Add one <h1> tag with your main keyword. Example: <h1>SPHN Online — Official Website</h1>'
      : h1Count > 1
        ? `You have ${h1Count} H1 tags. Use only ONE — it confuses Google about your page's main topic.`
        : "Good — one H1 found.",
    impact: "high",
  });

  if (h1Text && !h1HasKeyword && targetKeywords.length > 0) {
    checks.push({
      id: "h1-keyword",
      category: "critical",
      status: "warning",
      label: "Keyword in H1",
      value: "Keyword missing from H1",
      recommendation: `Put your main keyword in the H1 tag. It tells Google what your page is about.`,
      impact: "high",
    });
  }

  // 5. H2/H3 headings
  const h2Count = countTags(html, "h2");
  const h3Count = countTags(html, "h3");
  checks.push({
    id: "headings",
    category: "important",
    status: h2Count === 0 ? "warning" : "pass",
    label: "Subheadings (H2/H3)",
    value: `${h2Count} H2 tags, ${h3Count} H3 tags`,
    recommendation: h2Count === 0
      ? "Add H2 subheadings to structure your content. Each section should have a heading. Use your keywords in them."
      : "Good — you have subheadings. Make sure they include your target keywords naturally.",
    impact: "medium",
  });

  // 6. Canonical URL
  const canonical = (() => {
    const m = html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']*)["']/i)
      ?? html.match(/<link[^>]+href=["']([^"']*)[^>]+rel=["']canonical["']/i);
    return m ? m[1] : null;
  })();
  checks.push({
    id: "canonical",
    category: "important",
    status: !canonical ? "warning" : "pass",
    label: "Canonical URL",
    value: canonical ?? null,
    recommendation: !canonical
      ? `Add a canonical tag to prevent duplicate content issues: <link rel="canonical" href="${url}">`
      : "Canonical URL is set.",
    impact: "medium",
  });

  // 7. Robots meta
  const robotsMeta = getMeta(html, "robots");
  const isBlocked = robotsMeta?.toLowerCase().includes("noindex");
  checks.push({
    id: "robots-meta",
    category: "critical",
    status: isBlocked ? "fail" : "pass",
    label: "Robots Meta Tag",
    value: robotsMeta ?? "Not set (defaults to index, follow)",
    recommendation: isBlocked
      ? 'CRITICAL: Your page has "noindex" set. Google will NOT rank this page. Remove noindex immediately!'
      : 'Page is set to be indexed by Google. Good.',
    impact: "high",
  });

  // 8. Viewport meta (mobile-friendly)
  const viewport = getMeta(html, "viewport");
  checks.push({
    id: "viewport",
    category: "important",
    status: viewport ? "pass" : "fail",
    label: "Mobile Viewport Tag",
    value: viewport ?? null,
    recommendation: !viewport
      ? 'Add a viewport meta tag: <meta name="viewport" content="width=device-width, initial-scale=1">. Google uses mobile-first indexing — if your site isn\'t mobile-friendly, rankings suffer.'
      : "Mobile viewport is configured.",
    impact: "high",
  });

  // 9. Open Graph tags
  const ogTitle = getOg(html, "title");
  const ogDesc = getOg(html, "description");
  const ogImage = getOg(html, "image");
  checks.push({
    id: "og-tags",
    category: "important",
    status: (!ogTitle && !ogDesc && !ogImage) ? "warning" : ogImage ? "pass" : "warning",
    label: "Open Graph / Social Tags",
    value: [ogTitle && "og:title ✓", ogDesc && "og:description ✓", ogImage && "og:image ✓"].filter(Boolean).join(", ") || "None found",
    recommendation: !ogTitle
      ? 'Add Open Graph tags for better sharing on social media. Social shares can lead to backlinks.\n<meta property="og:title" content="SPHN Online">\n<meta property="og:description" content="...">\n<meta property="og:image" content="https://yoursite.com/image.jpg">'
      : !ogImage
        ? "Add an og:image tag. Posts with images get significantly more clicks and shares."
        : "Open Graph tags are well configured.",
    impact: "medium",
  });

  // 10. Structured data (JSON-LD)
  const hasJsonLd = html.includes('type="application/ld+json"') || html.includes("type='application/ld+json'");
  checks.push({
    id: "structured-data",
    category: "important",
    status: hasJsonLd ? "pass" : "warning",
    label: "Structured Data (Schema.org)",
    value: hasJsonLd ? "JSON-LD schema found ✓" : "None detected",
    recommendation: hasJsonLd
      ? "Structured data is present — this helps Google show rich results."
      : `Add JSON-LD structured data. It helps Google understand your site and can unlock rich snippets.\n<script type="application/ld+json">\n{"@context":"https://schema.org","@type":"WebSite","name":"SPHN","url":"${url}"}\n</script>`,
    impact: "medium",
  });

  // 11. Image alt tags
  const imgTags = html.match(/<img[^>]+>/gi) ?? [];
  const imgsWithoutAlt = imgTags.filter((img) => !img.includes("alt=") || img.match(/alt=["']\s*["']/));
  checks.push({
    id: "img-alt",
    category: "important",
    status: imgsWithoutAlt.length === 0 ? "pass" : imgTags.length > 0 && imgsWithoutAlt.length === imgTags.length ? "fail" : "warning",
    label: "Image Alt Text",
    value: `${imgTags.length} images, ${imgsWithoutAlt.length} missing alt text`,
    recommendation: imgsWithoutAlt.length === 0
      ? "All images have alt text — good."
      : `${imgsWithoutAlt.length} image(s) are missing alt text. Add descriptive alt text with your keywords. Example: alt="SPHN online platform screenshot"`,
    impact: "medium",
  });

  // 12. Internal links
  const internalLinks = (html.match(/href=["'](?!https?:\/\/)(?!mailto:)(?!tel:)[^"'#]+["']/gi) ?? []).length;
  checks.push({
    id: "internal-links",
    category: "important",
    status: internalLinks === 0 ? "warning" : internalLinks < 3 ? "warning" : "pass",
    label: "Internal Links",
    value: `${internalLinks} internal links found`,
    recommendation: internalLinks < 3
      ? "Add more internal links between your pages. Internal linking helps Google crawl your site and distributes page authority."
      : "Good internal linking structure.",
    impact: "low",
  });

  // 13. Keyword in body content
  const bodyText = stripTags(html);
  const wordCount = bodyText.split(/\s+/).filter(Boolean).length;
  checks.push({
    id: "word-count",
    category: "important",
    status: wordCount < 100 ? "fail" : wordCount < 300 ? "warning" : "pass",
    label: "Page Content Length",
    value: `${wordCount} words`,
    recommendation: wordCount < 100
      ? "Your page has very little text. Google needs content to understand what your page is about. Add at least 300–500 words of relevant content."
      : wordCount < 300
        ? "Content is thin. Pages with 500+ words tend to rank better. Add more useful content."
        : "Good amount of content.",
    impact: "high",
  });

  // 14. Keyword frequency in body
  if (targetKeywords.length > 0) {
    for (const kw of targetKeywords.slice(0, 3)) {
      const count = (bodyText.toLowerCase().split(kw.toLowerCase()).length - 1);
      checks.push({
        id: `keyword-${kw.replace(/\s+/g, "-")}`,
        category: "important",
        status: count === 0 ? "fail" : count < 2 ? "warning" : "pass",
        label: `Keyword: "${kw}"`,
        value: count === 0 ? "Not found on page" : `Found ${count} time(s)`,
        recommendation: count === 0
          ? `The keyword "${kw}" doesn't appear on your page at all. Add it to your title, headings, and content naturally.`
          : count < 2
            ? `"${kw}" appears only once. Use it 2–4 times naturally in headings and paragraphs.`
            : `Good — "${kw}" appears ${count} times.`,
        impact: "high",
      });
    }
  }

  // 15. sitemap.xml
  const sitemapResult = await checkUrl(`${baseUrl}/sitemap.xml`);
  checks.push({
    id: "sitemap",
    category: "important",
    status: sitemapResult.ok ? "pass" : "warning",
    label: "sitemap.xml",
    value: sitemapResult.ok ? `${baseUrl}/sitemap.xml ✓` : "Not found",
    recommendation: sitemapResult.ok
      ? "Sitemap found — submit it to Google Search Console for faster indexing."
      : `Create a sitemap.xml at ${baseUrl}/sitemap.xml and submit it to Google Search Console at https://search.google.com/search-console`,
    impact: "medium",
  });

  // 16. robots.txt
  const robotsResult = await checkUrl(`${baseUrl}/robots.txt`);
  checks.push({
    id: "robots-txt",
    category: "important",
    status: robotsResult.ok ? "pass" : "warning",
    label: "robots.txt",
    value: robotsResult.ok ? `${baseUrl}/robots.txt ✓` : "Not found",
    recommendation: robotsResult.ok
      ? "robots.txt found — make sure it's not blocking Googlebot."
      : `Create a robots.txt file:\nUser-agent: *\nAllow: /\nSitemap: ${baseUrl}/sitemap.xml`,
    impact: "medium",
  });

  // Keywords
  const keywords = getKeywordDensity(bodyText);
  const missingKeywords = targetKeywords.filter((k) => !bodyText.toLowerCase().includes(k.toLowerCase()));

  return buildResult(url, checks, keywords, missingKeywords);
}

function buildResult(url: string, checks: SeoCheck[], keywords: { word: string; count: number; density: string }[], missingKeywords: string[]): SeoResult {
  const passed = checks.filter((c) => c.status === "pass").length;
  const warnings = checks.filter((c) => c.status === "warning").length;
  const failed = checks.filter((c) => c.status === "fail").length;
  const total = checks.length;

  // Score: pass=100, warning=50, fail=0, weighted by impact
  const impactWeight = { high: 3, medium: 2, low: 1 };
  let totalWeight = 0, earnedWeight = 0;
  for (const c of checks) {
    const w = impactWeight[c.impact];
    totalWeight += w;
    if (c.status === "pass") earnedWeight += w;
    else if (c.status === "warning") earnedWeight += w * 0.5;
  }
  const score = totalWeight > 0 ? Math.round((earnedWeight / totalWeight) * 100) : 0;
  const grade: SeoResult["grade"] = score >= 90 ? "A" : score >= 75 ? "B" : score >= 60 ? "C" : score >= 40 ? "D" : "F";

  return {
    url,
    score,
    grade,
    fetchedAt: new Date().toISOString(),
    checks,
    keywords,
    topKeywordsMissing: missingKeywords,
    summary: { passed, warnings, failed },
  };
}
