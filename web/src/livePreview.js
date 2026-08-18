import { Decoration, ViewPlugin, WidgetType } from "@codemirror/view";
import { syntaxTree } from "@codemirror/language";
import { parseSignedUrl, fileNameOf, formatRemain } from "./signedUrl.js";
import { resolveImage, hasImageResolver } from "./imageResolver.js";
import { selectionTouches } from "./tableView.js";
import { decorateInlineHtml } from "./inlineStyle.js";

/* ------------------------------------------------------------------
   Widgets
   ------------------------------------------------------------------ */

/**
 * 图片。链接大多是带签名、一小时后失效的，所以这个 widget 有四种状态：
 *   loading  → 正在拉
 *   ok       → 显示出来了（快过期时右上角挂个角标）
 *   expired  → 签名到期，显示占位
 *   error    → 链接本身有问题
 * 到期时刻用定时器切到 expired，不用等用户刷新页面才发现图没了。
 */
class ImageWidget extends WidgetType {
  constructor(src, alt) {
    super();
    this.src = src;
    this.alt = alt;
    const info = parseSignedUrl(src);
    this.expiresAt = info.expiresAt;
    this.scheme = info.scheme;
  }

  eq(o) { return o.src === this.src && o.alt === this.alt; }

  toDOM(view) {
    const wrap = document.createElement("span");
    wrap.className = "cm-md-img";
    wrap.dataset.state = "loading";
    this.view = view;
    this.wrap = wrap;
    this.timer = null;

    if (this.expiresAt && this.expiresAt <= Date.now()) {
      this.renderExpired();   // 已经过期了，连请求都不用发
    } else {
      this.renderImage(this.src);
      this.armTimer();
    }
    return wrap;
  }

  /* 到期瞬间自动切换状态 */
  armTimer() {
    clearTimeout(this.timer);
    if (!this.expiresAt) return;
    const delay = this.expiresAt - Date.now();
    if (delay <= 0) return;
    // setTimeout 上限约 24.8 天，签名链接不会那么长，直接设即可
    this.timer = setTimeout(() => this.renderExpired(), delay);

    // 快到期时提前挂角标
    const warnAt = delay - 10 * 60000;
    if (warnAt > 0) setTimeout(() => this.refreshBadge(), warnAt);
    else this.refreshBadge();
  }

  renderImage(url) {
    const wrap = this.wrap;
    wrap.textContent = "";
    wrap.dataset.state = "loading";

    const img = document.createElement("img");
    img.src = url;
    img.alt = this.alt || "";
    img.loading = "lazy";
    img.addEventListener("load", () => {
      wrap.dataset.state = "ok";
      this.refreshBadge();
      // 图片加载完高度会变，不重新测量的话光标位置会算错
      this.view && this.view.requestMeasure();
    });
    img.addEventListener("error", () => {
      // 分不清是过期还是链接本身坏了，就按签名信息判断
      if (this.expiresAt) this.renderExpired();
      else this.renderError();
    });
    wrap.appendChild(img);
  }

  refreshBadge() {
    const wrap = this.wrap;
    if (!wrap || wrap.dataset.state !== "ok") return;
    const old = wrap.querySelector(".cm-md-img-badge");
    if (old) old.remove();
    if (!this.expiresAt) return;
    const left = this.expiresAt - Date.now();
    if (left <= 0 || left > 10 * 60000) return;
    const badge = document.createElement("span");
    badge.className = "cm-md-img-badge";
    badge.textContent = formatRemain(left);
    wrap.appendChild(badge);
  }

  renderExpired() {
    const wrap = this.wrap;
    if (!wrap) return;
    clearTimeout(this.timer);
    wrap.dataset.state = "expired";
    wrap.textContent = "";

    const box = document.createElement("span");
    box.className = "cm-md-img-placeholder";

    const title = document.createElement("span");
    title.className = "cm-md-img-title";
    title.textContent = "图片已过期";
    box.appendChild(title);

    const name = document.createElement("span");
    name.className = "cm-md-img-name";
    name.textContent = fileNameOf(this.src) + (this.scheme ? ` · ${this.scheme}` : "");
    box.appendChild(name);

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cm-md-img-retry";
    btn.textContent = hasImageResolver() ? "重新签发" : "重新载入";
    btn.addEventListener("mousedown", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      btn.disabled = true;
      btn.textContent = "请求中…";
      const fresh = await resolveImage(this.src);
      const url = fresh || this.src;
      if (fresh) {
        const info = parseSignedUrl(fresh);
        this.expiresAt = info.expiresAt;
        this.scheme = info.scheme || this.scheme;
      }
      this.renderImage(url);
      this.armTimer();
    });
    box.appendChild(btn);

    wrap.appendChild(box);
    this.view && this.view.requestMeasure();
  }

  renderError() {
    const wrap = this.wrap;
    if (!wrap) return;
    wrap.dataset.state = "error";
    wrap.textContent = "";
    const box = document.createElement("span");
    box.className = "cm-md-img-placeholder cm-md-img-error";
    box.textContent = "图片打不开：" + fileNameOf(this.src);
    wrap.appendChild(box);
    this.view && this.view.requestMeasure();
  }

  destroy() { clearTimeout(this.timer); }

  ignoreEvent() { return false; }   // 让"重新载入"按钮能收到点击
}

/** 代码块顶部那行 ``` 换成一个语言角标 */
class LangWidget extends WidgetType {
  constructor(label) { super(); this.label = label; }
  eq(o) { return o.label === this.label; }
  toDOM() {
    const el = document.createElement("span");
    el.className = "cm-md-lang";
    el.textContent = this.label;
    return el;
  }
}

class HrWidget extends WidgetType {
  eq() { return true; }
  toDOM() {
    const el = document.createElement("span");
    el.className = "cm-md-hr";
    return el;
  }
}

class BulletWidget extends WidgetType {
  constructor(depth) { super(); this.depth = depth; }
  eq(o) { return o.depth === this.depth; }
  toDOM() {
    const el = document.createElement("span");
    el.className = "cm-md-bullet";
    el.textContent = ["•", "◦", "▪"][this.depth % 3];
    return el;
  }
}

class CheckWidget extends WidgetType {
  constructor(checked, from, to) { super(); this.checked = checked; this.from = from; this.to = to; }
  eq(o) { return o.checked === this.checked && o.from === this.from; }
  toDOM(view) {
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = this.checked;
    box.className = "cm-md-check";
    box.addEventListener("mousedown", (e) => {
      e.preventDefault();
      view.dispatch({
        changes: { from: this.from, to: this.to, insert: this.checked ? "[ ]" : "[x]" },
      });
    });
    return box;
  }
  ignoreEvent() { return false; }
}

/* ------------------------------------------------------------------
   构建装饰集合
   ------------------------------------------------------------------ */

const HIDE = Decoration.replace({});

function activeLineNumbers(state) {
  const set = new Set();
  for (const r of state.selection.ranges) {
    const a = state.doc.lineAt(r.from).number;
    const b = state.doc.lineAt(r.to).number;
    for (let i = a; i <= b; i++) set.add(i);
  }
  return set;
}

function buildDecorations(view) {
  const { state } = view;
  const active = activeLineNumbers(state);
  const ranges = [];
  const seenLines = new Set();

  const addLineClass = (pos, cls) => {
    const key = pos + "|" + cls;
    if (seenLines.has(key)) return;
    seenLines.add(key);
    ranges.push(Decoration.line({ class: cls }).range(pos));
  };
  const addLineClassRange = (from, to, cls) => {
    let ln = state.doc.lineAt(from);
    while (true) {
      addLineClass(ln.from, cls);
      if (ln.to >= to || ln.number >= state.doc.lines) break;
      ln = state.doc.line(ln.number + 1);
    }
  };
  const hide = (from, to) => { if (to > from) ranges.push(HIDE.range(from, to)); };
  const dim = (from, to) => { if (to > from) ranges.push(Decoration.mark({ class: "cm-md-mark" }).range(from, to)); };
  const mark = (from, to, cls) => { if (to > from) ranges.push(Decoration.mark({ class: cls }).range(from, to)); };

  for (const { from, to } of view.visibleRanges) {
    syntaxTree(state).iterate({
      from, to,
      enter: (node) => {
        const name = node.name;
        const nf = node.from, nt = node.to;
        const line = state.doc.lineAt(nf);
        const live = active.has(line.number);   // 光标在这行 → 显示原始符号
        const parent = node.node.parent ? node.node.parent.name : "";

        // ---- 标题 ----
        const h = /^ATXHeading(\d)$/.exec(name);
        if (h) { addLineClass(line.from, "cm-md-h cm-md-h" + h[1]); return; }
        if (/^SetextHeading(\d)$/.exec(name)) {
          addLineClass(line.from, "cm-md-h cm-md-h" + /^SetextHeading(\d)$/.exec(name)[1]);
          return;
        }
        if (name === "HeaderMark") {
          if (live) { dim(nf, nt); return; }
          // 连同后面那个空格一起藏掉，文字才不会被顶出去
          const trailing = state.doc.sliceString(nt, nt + 1) === " " ? 1 : 0;
          hide(nf, Math.min(nt + trailing, line.to));
          return;
        }

        // ---- 行内强调 ----
        if (name === "StrongEmphasis") { mark(nf, nt, "cm-md-strong"); return; }
        if (name === "Emphasis") { mark(nf, nt, "cm-md-em"); return; }
        if (name === "Strikethrough") { mark(nf, nt, "cm-md-strike"); return; }
        if (name === "EmphasisMark" || name === "StrikethroughMark") {
          live ? dim(nf, nt) : hide(nf, nt);
          return;
        }

        // ---- 行内代码 ----
        if (name === "InlineCode") { mark(nf, nt, "cm-md-code"); return; }

        // ---- 代码块 ----
        if (name === "FencedCode" || name === "CodeBlock") {
          addLineClassRange(nf, nt, "cm-md-fence");
          // 代码块按「整块」判断，不按行——光标在块里任意位置都显示原始的 ```
          if (name !== "FencedCode" || selectionTouches(state, nf, nt)) return;

          const open = state.doc.lineAt(nf);
          const info = /^\s*(?:```|~~~)\s*(\S*)/.exec(open.text);
          const label = (info && info[1]) ? info[1].toUpperCase() : "代码";
          ranges.push(Decoration.replace({ widget: new LangWidget(label) }).range(open.from, open.to));

          const close = state.doc.lineAt(nt);
          if (close.number !== open.number && /^\s*(?:```|~~~)\s*$/.test(close.text)) {
            hide(close.from, close.to);
          }
          return;
        }
        if (name === "CodeMark") {
          if (parent === "FencedCode") return;   // 上面整块处理过了
          live ? dim(nf, nt) : hide(nf, nt);
          return;
        }
        if (name === "CodeInfo") return;

        // ---- 链接 ----
        if (name === "Link") { mark(nf, nt, "cm-md-link"); return; }
        if (name === "LinkMark") {
          if (live) { dim(nf, nt); return; }
          if (parent === "Image") return;   // 图片整体处理
          hide(nf, nt);
          return;
        }
        if (name === "URL" || name === "LinkTitle") {
          if (parent === "Image") return;
          live ? dim(nf, nt) : hide(nf, nt);
          return;
        }

        // ---- 图片：整体换成真图 ----
        if (name === "Image") {
          if (live) { dim(nf, nt); return; }
          const raw = state.doc.sliceString(nf, nt);
          const m = /^!\[([^\]]*)\]\(\s*<?([^\s)>]+)>?(?:\s+"[^"]*")?\s*\)$/.exec(raw);
          if (m && m[2]) {
            ranges.push(Decoration.replace({ widget: new ImageWidget(m[2], m[1]) }).range(nf, nt));
          }
          return;
        }

        // ---- 引用 ----
        if (name === "Blockquote") { addLineClassRange(nf, nt, "cm-md-quote"); return; }
        if (name === "QuoteMark") {
          if (live) { dim(nf, nt); return; }
          const trailing = state.doc.sliceString(nt, nt + 1) === " " ? 1 : 0;
          hide(nf, nt + trailing);
          return;
        }

        // ---- 列表 ----
        if (name === "ListMark") {
          if (live) { dim(nf, nt); return; }
          const li = node.node.parent;
          const list = li && li.parent ? li.parent.name : "";
          // 待办项后面紧跟复选框，就别再画圆点了
          if (/^\s*\[[ xX]\]/.test(state.doc.sliceString(nt, nt + 5))) { hide(nf, nt); return; }
          if (list === "BulletList") {
            let depth = 0, p = li && li.parent;
            while (p) { if (p.name === "BulletList" || p.name === "OrderedList") depth++; p = p.parent; }
            ranges.push(Decoration.replace({ widget: new BulletWidget(depth - 1) }).range(nf, nt));
          } else {
            dim(nf, nt);
          }
          return;
        }
        if (name === "TaskMarker") {
          if (live) { dim(nf, nt); return; }
          const checked = /[xX]/.test(state.doc.sliceString(nf, nt));
          ranges.push(Decoration.replace({ widget: new CheckWidget(checked, nf, nt) }).range(nf, nt));
          return;
        }

        // ---- 分隔线 ----
        if (name === "HorizontalRule") {
          if (live) { dim(nf, nt); return; }
          // 注意：ViewPlugin 不允许提供 block 装饰，这里用行内替换铺满整行
          ranges.push(Decoration.replace({ widget: new HrWidget() }).range(line.from, line.to));
          return;
        }

        // ---- 表格 ----
        if (name === "Table") {
          // 光标在表格外时由 tableView 换成真表格，这里不能再加行装饰
          if (selectionTouches(state, nf, nt)) addLineClassRange(nf, nt, "cm-md-table");
          return;
        }
        if (name === "TableDelimiter") { dim(nf, nt); return; }
        if (name === "TableHeader") { mark(nf, nt, "cm-md-th"); return; }
      },
    });
  }

  // <span style="..."> 不走语法树，单独用正则扫一遍
  decorateInlineHtml(state, (n) => active.has(n), (r) => ranges.push(r), Decoration);

  // Decoration.set 的第二个参数会帮我们排序，省得手动维护顺序
  return Decoration.set(ranges, true);
}

export const livePreview = ViewPlugin.fromClass(
  class {
    constructor(view) { this.decorations = buildDecorations(view); }
    update(u) {
      if (u.docChanged || u.selectionSet || u.viewportChanged || u.focusChanged) {
        this.decorations = buildDecorations(u.view);
      }
    }
  },
  {
    decorations: (v) => v.decorations,
    provide: () => [],
  }
);
