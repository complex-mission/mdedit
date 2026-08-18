/**
 * 字号和颜色。
 *
 * ⚠️ Markdown 规范里没有字号和颜色。唯一的办法是内嵌一段 HTML：
 *     <span style="color:#B4544A">红字</span>
 * 编辑器里能正常显示，但**目标网站认不认这段 HTML 完全由它自己决定**——
 * 很多站点出于安全会把 style 属性甚至整个标签过滤掉。用之前请先发一篇测试。
 *
 * 这里只允许三个属性，既是安全考虑，也是因为其他属性被过滤的概率更高。
 */

const SAFE_PROPS = new Set(["color", "font-size", "background-color"]);

export const FONT_SIZES = [
  { label: "特小", value: "0.75em" },
  { label: "小", value: "0.875em" },
  { label: "默认", value: null },
  { label: "大", value: "1.25em" },
  { label: "特大", value: "1.5em" },
  { label: "超大", value: "2em" },
];

export const TEXT_COLORS = [
  { label: "墨", value: "#17251C" },
  { label: "灰", value: "#6B7A70" },
  { label: "红", value: "#C2483C" },
  { label: "橙", value: "#A9641E" },
  { label: "绿", value: "#009245" },
  { label: "蓝", value: "#176E8F" },
  { label: "紫", value: "#7C4FA6" },
];

export const BG_COLORS = [
  { label: "黄", value: "#FBF0C4" },
  { label: "绿", value: "#D9F2E2" },
  { label: "蓝", value: "#D8E9F0" },
  { label: "粉", value: "#F6DEDC" },
];

/** 只放行白名单属性，挡掉 url() / javascript: 之类 */
export function sanitizeStyle(raw) {
  return String(raw)
    .split(";")
    .map((part) => {
      const i = part.indexOf(":");
      if (i < 0) return null;
      const k = part.slice(0, i).trim().toLowerCase();
      const v = part.slice(i + 1).trim();
      if (!SAFE_PROPS.has(k) || !v) return null;
      if (/[<>(){}]|url|expression|javascript|@import/i.test(v)) return null;
      return `${k}:${v}`;
    })
    .filter(Boolean)
    .join(";");
}

function parseStyle(raw) {
  const map = new Map();
  for (const part of String(raw).split(";")) {
    const i = part.indexOf(":");
    if (i < 0) continue;
    map.set(part.slice(0, i).trim().toLowerCase(), part.slice(i + 1).trim());
  }
  return map;
}

const serialize = (map) =>
  [...map.entries()].filter(([, v]) => v).map(([k, v]) => `${k}:${v}`).join(";");

const OPEN_RE = /<span\s+style\s*=\s*"([^"]*)"\s*>$/i;
const CLOSE = "</span>";
// 别手算这个长度——数错一个字符，下次就判断不出"选区已被包住"，于是套娃
const openTag = (style) => `<span style="${style}">`;

/**
 * 选区正好被一个 span 裹着？是的话返回它的范围和样式，
 * 这样重复设置不会套娃成 <span><span><span>。
 */
function enclosingSpan(state, from, to) {
  const before = state.sliceDoc(Math.max(0, from - 120), from);
  const m = OPEN_RE.exec(before);
  if (!m) return null;
  if (state.sliceDoc(to, to + CLOSE.length).toLowerCase() !== CLOSE) return null;
  return {
    openFrom: from - m[0].length,
    openTo: from,
    closeFrom: to,
    closeTo: to + CLOSE.length,
    style: m[1],
  };
}

/**
 * 设置一个样式属性。value 传 null 表示去掉这个属性。
 * 返回 true 表示确实写入了 HTML（调用方可以据此提示用户）。
 */
export function applyInlineStyle(view, prop, value) {
  const { state } = view;
  const r = state.selection.main;
  const wrap = enclosingSpan(state, r.from, r.to);

  if (wrap) {
    const map = parseStyle(wrap.style);
    if (value) map.set(prop, value);
    else map.delete(prop);
    const style = sanitizeStyle(serialize(map));
    const inner = state.sliceDoc(wrap.openTo, wrap.closeFrom);

    // 属性删光了就把标签一起去掉，别留个空壳
    const insert = style ? openTag(style) + inner + CLOSE : inner;
    const anchor = wrap.openFrom + (style ? openTag(style).length : 0);
    view.dispatch({
      changes: { from: wrap.openFrom, to: wrap.closeTo, insert },
      selection: { anchor, head: anchor + inner.length },
    });
    view.focus();
    return !!style;
  }

  if (!value) { view.focus(); return false; }

  const style = sanitizeStyle(`${prop}:${value}`);
  if (!style) { view.focus(); return false; }
  const inner = state.sliceDoc(r.from, r.to) || "文字";
  const insert = openTag(style) + inner + CLOSE;
  const anchor = r.from + openTag(style).length;
  view.dispatch({
    changes: { from: r.from, to: r.to, insert },
    selection: { anchor, head: anchor + inner.length },
  });
  view.focus();
  return true;
}

/** 去掉选区内（或包裹选区）的所有 span 样式 */
export function clearInlineStyle(view) {
  const { state } = view;
  const r = state.selection.main;
  const wrap = enclosingSpan(state, r.from, r.to);
  if (wrap) {
    const inner = state.sliceDoc(wrap.openTo, wrap.closeFrom);
    view.dispatch({
      changes: { from: wrap.openFrom, to: wrap.closeTo, insert: inner },
      selection: { anchor: wrap.openFrom, head: wrap.openFrom + inner.length },
    });
    view.focus();
    return;
  }
  if (r.empty) { view.focus(); return; }
  const text = state.sliceDoc(r.from, r.to);
  const stripped = text.replace(/<span\s+style\s*=\s*"[^"]*"\s*>/gi, "").replace(/<\/span>/gi, "");
  if (stripped === text) { view.focus(); return; }
  view.dispatch({
    changes: { from: r.from, to: r.to, insert: stripped },
    selection: { anchor: r.from, head: r.from + stripped.length },
  });
  view.focus();
}

/** 当前选区已经带了哪些样式，用于给菜单打勾 */
export function currentStyle(state) {
  const r = state.selection.main;
  const wrap = enclosingSpan(state, r.from, r.to);
  return wrap ? parseStyle(wrap.style) : new Map();
}

const SPAN_RE = /<span\s+style\s*=\s*"([^"]*)"\s*>([\s\S]*?)<\/span>/gi;

/**
 * 把 <span style="..."> 渲染成真效果：标签藏起来，样式贴到中间的文字上。
 * 光标在标签所在行时把标签露出来（压淡显示），方便手改。
 */
export function decorateInlineHtml(state, isActive, add, Decoration) {
  const text = state.doc.toString();
  if (text.length > 400000) return;   // 文档特别大就跳过，别拖慢输入
  SPAN_RE.lastIndex = 0;
  let m;
  while ((m = SPAN_RE.exec(text))) {
    const style = sanitizeStyle(m[1]);
    if (!style) continue;
    const inner = m[2];
    const openLen = m[0].length - inner.length - CLOSE.length;
    const openFrom = m.index;
    const openTo = openFrom + openLen;
    const closeFrom = openTo + inner.length;
    const closeTo = closeFrom + CLOSE.length;

    add(Decoration.mark({ attributes: { style } }).range(openTo, closeFrom));

    const live =
      isActive(state.doc.lineAt(openFrom).number) ||
      isActive(state.doc.lineAt(closeFrom).number);
    if (live) {
      add(Decoration.mark({ class: "cm-md-mark" }).range(openFrom, openTo));
      add(Decoration.mark({ class: "cm-md-mark" }).range(closeFrom, closeTo));
    } else {
      add(Decoration.replace({}).range(openFrom, openTo));
      add(Decoration.replace({}).range(closeFrom, closeTo));
    }
  }
}
