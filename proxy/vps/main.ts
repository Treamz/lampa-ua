// VPS-вихід для CORS-проксі: Worker на Cloudflare пересилає сюди запити,
// бо Ashdi й AniTube блокують адреси Cloudflare. Доступ лише з секретом.
const SECRET = Deno.env.get("PROXY_SECRET") ?? "";
const ALLOW = /(^|\.)(animeon\.club|moonanime\.(net|art|vip)|mooncdn\.wtf|fenixplay\.xyz|ashdi\.vip|uakino\.[a-z]+|uaserials\.[a-z]+|uafix\.net|eneyida\.tv|klonua\.com|kinotron\.tv|anitube\.in\.ua|animeua\.club|tortuga\.[a-z]+|hdvb[a-z0-9]*\.[a-z]+|zetvideo\.net|monstro[a-z0-9]*\.[a-z]+|uacdn\.[a-z]+)$/i;
// Український вихід (UA_PROXY_URL у .env, HTTP-проксі з логіном): сторінки й плеєри, які
// показують відео лише українським IP. Відео (сегменти, CDN sNN.hdvbua.pro) — лише напряму:
// ліміт трафіку проксі ~100 ГБ/міс.
const UA_HOSTS = /(^|\.)(uaserials|uakino|eneyida)\.[a-z]+$|^(www\.)?hdvb[a-z0-9-]*\.[a-z]+$/i;
const MEDIA = /\.(ts|m4s|mp4|m4a|aac|vtt|srt|jpe?g|png|webp|gif)(\?|$)/i;
let uaClient: Deno.HttpClient | null = null;
const UA_PROXY_URL = Deno.env.get("UA_PROXY_URL") ?? "";
if (UA_PROXY_URL) {
  const p = new URL(UA_PROXY_URL);
  uaClient = Deno.createHttpClient({
    proxy: {
      url: `${p.protocol}//${p.host}`,
      basicAuth: p.username ? { username: decodeURIComponent(p.username), password: decodeURIComponent(p.password) } : undefined,
    },
  });
}

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

Deno.serve({ port: 8000 }, async (req) => {
  const u = new URL(req.url);
  if (u.pathname === "/health") return new Response(uaClient ? "ok ua" : "ok");
  if (!SECRET || req.headers.get("X-Proxy-Secret") !== SECRET) return new Response("forbidden", { status: 403 });
  const target = u.searchParams.get("url");
  let t: URL;
  try { t = new URL(target ?? ""); } catch { return new Response("bad url", { status: 400 }); }
  if (!/^https?:$/.test(t.protocol) || !ALLOW.test(t.hostname)) return new Response("host not allowed", { status: 403 });
  const h = new Headers();
  h.set("User-Agent", UA);
  h.set("Accept", req.headers.get("Accept") ?? "*/*");
  h.set("Accept-Language", "uk-UA,uk;q=0.9,en;q=0.8");
  h.set("Referer", req.headers.get("X-Referer") ?? t.origin + "/");
  for (const [from, to] of [["Range", "Range"], ["X-Origin", "Origin"], ["Content-Type", "Content-Type"], ["X-Requested-With", "X-Requested-With"], ["X-Cookie", "Cookie"]]) {
    const v = req.headers.get(from);
    if (v) h.set(to, v);
  }
  const init: RequestInit & { client?: Deno.HttpClient } = { method: req.method, headers: h, redirect: "follow", signal: AbortSignal.timeout(25000) };
  if (req.method === "POST") init.body = await req.arrayBuffer();
  const viaUa = !!uaClient && UA_HOSTS.test(t.hostname) && !MEDIA.test(t.pathname) && !req.headers.get("Range");
  if (viaUa) init.client = uaClient!;
  let r: Response;
  try { r = await fetch(t, init); } catch (e) { return new Response("upstream error: " + (e as Error).message, { status: 502 }); }
  const out = new Headers();
  for (const k of ["content-type", "content-length", "content-range", "accept-ranges", "cache-control", "last-modified", "etag"]) { const v = r.headers.get(k); if (v) out.set(k, v); }
  const sc = r.headers.getSetCookie();
  if (sc.length) out.set("X-Set-Cookie", sc.map((c) => c.split(";")[0]).join("; "));
  out.set("X-Final-Url", r.url);
  if (viaUa) out.set("X-Egress", "ua");
  return new Response(r.body, { status: r.status, headers: out });
});
