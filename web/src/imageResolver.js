/**
 * 过期图片的"续签"钩子。
 *
 * 默认没有接任何东西——过期的图片就显示"已过期"，你手动换个新链接。
 *
 * 如果你的服务能根据图片路径重新签发链接，在 main.js 里这样接上：
 *
 *   import { setImageResolver } from "./imageResolver.js";
 *
 *   setImageResolver(async (oldUrl) => {
 *     const key = new URL(oldUrl).pathname;              // 取出对象路径
 *     const res = await fetch("/api/sign?path=" + encodeURIComponent(key));
 *     if (!res.ok) return null;
 *     return (await res.json()).url;                     // 返回新的签名链接
 *   });
 *
 * 接上之后，过期图片上的"重新载入"按钮就能真的把图拉回来，
 * 而不只是拿旧链接再试一次。
 */

let resolver = null;

export function setImageResolver(fn) {
  resolver = typeof fn === "function" ? fn : null;
}

export function hasImageResolver() {
  return resolver !== null;
}

export async function resolveImage(url) {
  if (!resolver) return null;
  try {
    const next = await resolver(url);
    return typeof next === "string" && next ? next : null;
  } catch {
    return null;
  }
}
