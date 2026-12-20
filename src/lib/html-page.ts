import { SITE } from "./site";

const STYLE = `
  :root { color-scheme: light dark; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f6f5f2; color: #17171a; font-family: Tahoma, Arial, sans-serif; }
  main { max-width: 34rem; margin: 2rem; padding: 2rem; background: #fff; border: 1px solid #e6e3dc; border-radius: 16px; line-height: 2; text-align: right; }
  h1 { font-size: 1.25rem; margin: 0 0 0.75rem; }
  p { margin: 0.5rem 0; font-size: 0.95rem; color: #3d3d44; }
  a { color: #8a6510; }
  @media (prefers-color-scheme: dark) { body { background: #101013; color: #f3f2ee; } main { background: #17171b; border-color: #2a2a31; } p { color: #c9c8c2; } }
`;

/** Small standalone page for links opened from an email, outside the app shell. */
export function htmlPage(title: string, body: string, status = 200): Response {
  const html = `<!doctype html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>${escapeHtml(title)} | ${escapeHtml(SITE.name)}</title>
  <style>${STYLE}</style>
</head>
<body>
  <main>
    <h1>${escapeHtml(title)}</h1>
    ${body}
    <p><a href="${escapeHtml(SITE.url)}">بازگشت به ${escapeHtml(SITE.name)}</a></p>
  </main>
</body>
</html>`;
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "X-Frame-Options": "DENY",
    },
  });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
