/**
 * 从带签名的图片链接里解析出过期时间。
 * 各家云存储的签名参数不一样，这里覆盖常见的几种；认不出来就返回 null，
 * 交给 <img> 的 error 事件兜底。
 */

function toMs(n) {
  if (!Number.isFinite(n) || n <= 0) return null;
  return n > 1e12 ? n : n * 1000; // 有的用秒，有的用毫秒
}

// AWS 的 20260808T120000Z 格式
function parseAmzDate(s) {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(s || "");
  if (!m) return null;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
}

export function parseSignedUrl(raw) {
  let u;
  try {
    u = new URL(raw, typeof location !== "undefined" ? location.href : "http://x/");
  } catch {
    return { expiresAt: null, scheme: null };
  }
  const q = u.searchParams;
  const num = (k) => (q.has(k) ? Number(q.get(k)) : NaN);

  // S3 / R2 / MinIO 预签名（SigV4）
  if (q.has("X-Amz-Signature")) {
    const start = parseAmzDate(q.get("X-Amz-Date"));
    const ttl = num("X-Amz-Expires");
    return {
      expiresAt: start && Number.isFinite(ttl) ? start + ttl * 1000 : null,
      scheme: "S3 预签名",
    };
  }

  // 腾讯云 COS：q-sign-time=开始;结束
  if (q.has("q-sign-time")) {
    const end = Number((q.get("q-sign-time") || "").split(";")[1]);
    return { expiresAt: toMs(end), scheme: "腾讯云 COS" };
  }

  // Azure SAS
  if (q.has("sig") && q.has("se")) {
    const t = Date.parse(q.get("se"));
    return { expiresAt: Number.isFinite(t) ? t : null, scheme: "Azure SAS" };
  }

  // 七牛
  if (q.has("token") && q.has("e")) {
    return { expiresAt: toMs(num("e")), scheme: "七牛" };
  }

  // 阿里云 OSS / CloudFront / S3 SigV2
  if (q.has("Expires")) {
    const scheme = q.has("OSSAccessKeyId")
      ? "阿里云 OSS"
      : q.has("Key-Pair-Id")
        ? "CloudFront"
        : "预签名链接";
    return { expiresAt: toMs(num("Expires")), scheme };
  }

  // 通用写法：?expires= / ?exp= / ?expire=
  for (const k of ["expires", "expire", "expiry", "exp", "valid_until", "ttl_end"]) {
    const ms = toMs(num(k));
    // 太久远的数字多半不是时间戳，忽略
    if (ms && ms > Date.now() - 365 * 864e5) {
      return { expiresAt: ms, scheme: "签名链接" };
    }
  }

  return { expiresAt: null, scheme: null };
}

export function fileNameOf(raw) {
  try {
    const u = new URL(raw, typeof location !== "undefined" ? location.href : "http://x/");
    const name = decodeURIComponent(u.pathname.split("/").pop() || "");
    return name || u.hostname;
  } catch {
    return raw.slice(0, 48);
  }
}

export function formatRemain(ms) {
  if (ms <= 0) return "已过期";
  const min = Math.floor(ms / 60000);
  if (min < 1) return "不到 1 分钟后过期";
  if (min < 60) return `${min} 分钟后过期`;
  return `${Math.floor(min / 60)} 小时 ${min % 60} 分钟后过期`;
}

/** 数一数文档里有多少张图已经过期了 */
export function countExpired(text) {
  let total = 0, expired = 0, soon = 0;
  const re = /!\[[^\]]*\]\(\s*<?([^\s)>]+)>?[^)]*\)/g;
  let m;
  const now = Date.now();
  while ((m = re.exec(text))) {
    total++;
    const { expiresAt } = parseSignedUrl(m[1]);
    if (!expiresAt) continue;
    if (expiresAt <= now) expired++;
    else if (expiresAt - now < 10 * 60000) soon++;
  }
  return { total, expired, soon };
}
