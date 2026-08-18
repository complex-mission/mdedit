import { EditorView, keymap, highlightSpecialChars, drawSelection, dropCursor,
         rectangularSelection, crosshairCursor, placeholder } from "@codemirror/view";
import { EditorState, Prec, Compartment } from "@codemirror/state";
import { history, historyKeymap, defaultKeymap, indentWithTab } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { syntaxHighlighting, defaultHighlightStyle, bracketMatching } from "@codemirror/language";
import { livePreview } from "./livePreview.js";
import { htmlToMd } from "./htmlToMd.js";
import { editorTheme, codeHighlighting } from "./theme.js";
import { tableView } from "./tableView.js";
import { codeLanguages } from "./codeLanguages.js";
import { FONT_SIZES, TEXT_COLORS, BG_COLORS,
         applyInlineStyle, clearInlineStyle, currentStyle } from "./inlineStyle.js";
import { parseSignedUrl, formatRemain, countExpired } from "./signedUrl.js";
// import { setImageResolver } from "./imageResolver.js";  // 接签名服务见该文件注释

const $ = (s) => document.querySelector(s);
const liveCompartment = new Compartment();

/* ------------------------------------------------------------------
   编辑命令
   ------------------------------------------------------------------ */

// 用 mark 包住选区；没选中就插入占位符并选中它
function wrap(mark, placeholderText = "文字") {
  return (view) => {
    const changes = [];
    let sel = null;
    for (const r of view.state.selection.ranges) {
      const text = view.state.sliceDoc(r.from, r.to);
      if (text) {
        // 已经包着了就脱掉，做成开关
        const outer = view.state.sliceDoc(r.from - mark.length, r.to + mark.length);
        if (outer === mark + text + mark) {
          changes.push({ from: r.from - mark.length, to: r.to + mark.length, insert: text });
          sel = { anchor: r.from - mark.length, head: r.to - mark.length };
          continue;
        }
        changes.push({ from: r.from, to: r.to, insert: mark + text + mark });
        sel = { anchor: r.from + mark.length, head: r.to + mark.length };
      } else {
        changes.push({ from: r.from, insert: mark + placeholderText + mark });
        sel = { anchor: r.from + mark.length, head: r.from + mark.length + placeholderText.length };
      }
    }
    view.dispatch({ changes, selection: sel || undefined, scrollIntoView: true });
    return true;
  };
}

// 给选中的每一行加前缀（标题 / 列表 / 引用）
function linePrefix(prefix) {
  return (view) => {
    const { state } = view;
    const changes = [];
    const done = new Set();
    for (const r of state.selection.ranges) {
      const a = state.doc.lineAt(r.from).number;
      const b = state.doc.lineAt(r.to).number;
      let n = 0;
      for (let i = a; i <= b; i++) {
        if (done.has(i)) continue;
        done.add(i);
        const line = state.doc.line(i);
        const stripped = line.text.replace(/^\s*(?:#{1,6}\s+|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+|>\s?)/, "");
        const p = prefix === "1. " ? `${++n}. ` : prefix;
        const next = line.text === p + stripped ? stripped : p + stripped;   // 再按一次就取消
        changes.push({ from: line.from, to: line.to, insert: next });
      }
    }
    view.dispatch({ changes, scrollIntoView: true });
    return true;
  };
}

function insertBlock(text) {
  return (view) => {
    const r = view.state.selection.main;
    const line = view.state.doc.lineAt(r.from);
    const pad = line.text.trim() ? "\n\n" : "";
    view.dispatch({
      changes: { from: r.from, to: r.to, insert: pad + text },
      selection: { anchor: r.from + pad.length + text.length },
      scrollIntoView: true,
    });
    return true;
  };
}

// 回车时自动续列表 / 引用
const continueList = (view) => {
  const { state } = view;
  const r = state.selection.main;
  if (!r.empty) return false;
  const line = state.doc.lineAt(r.from);
  const m = /^(\s*)(?:([-*+])\s+(\[[ xX]\]\s+)?|(\d+)[.)]\s+|(>)\s?)/.exec(line.text);
  if (!m) return false;
  const rest = line.text.slice(m[0].length);
  if (!rest.trim()) {
    // 空条目再按回车 → 结束列表
    view.dispatch({ changes: { from: line.from, to: line.to, insert: "" } });
    return true;
  }
  let next;
  if (m[2]) next = `${m[1]}${m[2]} ${m[3] ? "[ ] " : ""}`;
  else if (m[4]) next = `${m[1]}${parseInt(m[4], 10) + 1}. `;
  else next = `${m[1]}> `;
  view.dispatch({
    changes: { from: r.from, insert: "\n" + next },
    selection: { anchor: r.from + 1 + next.length },
    scrollIntoView: true,
  });
  return true;
};

const CMDS = {
  h1: linePrefix("# "), h2: linePrefix("## "), h3: linePrefix("### "),
  bold: wrap("**"), italic: wrap("*"), strike: wrap("~~"), inlinecode: wrap("`", "代码"),
  ul: linePrefix("- "), ol: linePrefix("1. "), task: linePrefix("- [ ] "), quote: linePrefix("> "),
  link: (view) => {
    const r = view.state.selection.main;
    const text = view.state.sliceDoc(r.from, r.to) || "链接文字";
    const insert = `[${text}](https://)`;
    view.dispatch({
      changes: { from: r.from, to: r.to, insert },
      selection: { anchor: r.from + insert.length - 1 },
    });
    view.focus();
    return true;
  },
  image: (view) => {
    const r = view.state.selection.main;
    const insert = "![](图片链接)";
    view.dispatch({
      changes: { from: r.from, to: r.to, insert },
      // 选中"图片链接"四个字，直接粘贴就能覆盖
      selection: { anchor: r.from + 4, head: r.from + insert.length - 1 },
    });
    view.focus();
    return true;
  },
  codeblock: insertBlock("```\n\n```"),
  table: insertBlock("| 表头 | 表头 |\n| --- | --- |\n| 内容 | 内容 |"),
  hr: insertBlock("---\n"),
};

/* ------------------------------------------------------------------
   粘贴 / 拖放
   ------------------------------------------------------------------ */

const pasteHandler = EditorView.domEventHandlers({
  paste(event, view) {
    const cd = event.clipboardData;
    if (!cd) return false;

    // 不接收图片文件——这个编辑器不存图，只放链接
    if (Array.from(cd.files || []).some((f) => f.type.startsWith("image/"))) {
      event.preventDefault();
      flash("请粘贴图片链接，这里不接收图片文件");
      return true;
    }

    // 粘进来的要是个图片链接，直接包成 ![](...)
    const plain = (cd.getData("text/plain") || "").trim();
    if (plain && !/\s/.test(plain) && /^https?:\/\//i.test(plain) && looksLikeImage(plain)) {
      event.preventDefault();
      const r = view.state.selection.main;
      const alt = view.state.sliceDoc(r.from, r.to);
      const insert = `![${alt}](${plain})`;
      view.dispatch({
        changes: { from: r.from, to: r.to, insert },
        selection: { anchor: r.from + insert.length },
      });
      const { expiresAt } = parseSignedUrl(plain);
      flash(expiresAt ? "已插入图片 · " + formatRemain(expiresAt - Date.now()) : "已插入图片");
      return true;
    }

    const html = cd.getData("text/html");
    if (!html) return false;
    // 从别的 CodeMirror / 代码编辑器复制过来的，按纯文本处理
    if (/class="[^"]*cm-/.test(html)) return false;

    event.preventDefault();
    const box = document.createElement("div");
    box.innerHTML = html;
    box.querySelectorAll("script,style,meta,link").forEach((n) => n.remove());
    const md = htmlToMd(box);
    const r = view.state.selection.main;
    view.dispatch({
      changes: { from: r.from, to: r.to, insert: md },
      selection: { anchor: r.from + md.length },
    });
    flash("已转换为 Markdown");
    return true;
  },
  drop(event, view) {
    const files = Array.from(event.dataTransfer?.files || []);
    if (!files.some((f) => f.type.startsWith("image/"))) return false;
    event.preventDefault();
    flash("请粘贴图片链接，这里不接收图片文件");
    return true;
  },
});

/* ------------------------------------------------------------------
   保存 / 状态栏
   ------------------------------------------------------------------ */

let saveTimer = null;
let dirty = false;

async function save(view) {
  try {
    const res = await fetch("/api/doc", {
      method: "PUT",
      headers: { "Content-Type": "text/markdown; charset=utf-8" },
      body: view.state.doc.toString(),
    });
    if (!res.ok) throw new Error(res.statusText);
    const t = new Date();
    $("#saved").textContent = `已保存 ${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`;
    dirty = false;
  } catch {
    $("#saved").textContent = "保存失败，内容还在编辑器里";
  }
}

// 判断一个链接像不像图片：看后缀，或者带签名参数的路径里有图片后缀
function looksLikeImage(url) {
  try {
    const u = new URL(url);
    return /\.(png|jpe?g|gif|webp|avif|svg|bmp)$/i.test(u.pathname);
  } catch {
    return false;
  }
}

function updateCount(view) {
  const md = view.state.doc.toString();
  const chars = (md.match(/[\u4e00-\u9fa5]/g) || []).length + (md.match(/[a-zA-Z0-9]+/g) || []).length;
  $("#count").textContent = chars.toLocaleString() + " 字";
  $("#pages").textContent = Math.ceil(chars / 400) + " 页稿纸";

  const { total, expired, soon } = countExpired(md);
  const el = $("#images");
  if (!total) { el.textContent = ""; el.className = ""; return; }
  if (expired) { el.textContent = `${expired} 张图已过期`; el.className = "warn"; }
  else if (soon) { el.textContent = `${soon} 张图即将过期`; el.className = "warn"; }
  else { el.textContent = `${total} 张图`; el.className = ""; }
}

let flashTimer;
function flash(msg) {
  const el = $("#hint");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => el.classList.remove("show"), 2000);
}

/* ------------------------------------------------------------------
   字号 / 颜色菜单
   ------------------------------------------------------------------ */

const PREF_KEY = "cmmd:seen-about";
let warnedHtml = false;

// 第一次写入 HTML 时提醒一次——这东西目标网站不一定认
function noteHtmlOnce(wrote) {
  if (!wrote || warnedHtml) return;
  warnedHtml = true;
  flash("字号和颜色是内嵌 HTML，目标网站不一定支持 · 点右上角「排版说明」");
}

function buildMenus(view) {
  const sizeMenu = $("#menu-size");
  const colorMenu = $("#menu-color");

  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  };

  // --- 字号 ---
  sizeMenu.appendChild(el("span", "menu-label", "字号"));
  for (const { label, value } of FONT_SIZES) {
    const b = el("button", "menu-item");
    b.type = "button";
    b.appendChild(el("span", null, label));
    b.appendChild(el("span", "demo", value || "继承正文"));
    b.dataset.size = value || "";
    b.addEventListener("click", () => {
      noteHtmlOnce(applyInlineStyle(view, "font-size", value));
      closeMenus();
    });
    sizeMenu.appendChild(b);
  }
  sizeMenu.appendChild(el("span", "menu-note", "Markdown 没有字号，写出来是 HTML"));

  // --- 颜色 ---
  colorMenu.appendChild(el("span", "menu-label", "文字颜色"));
  const row = el("span", "swatches");
  for (const { label, value } of TEXT_COLORS) {
    const b = el("button", "swatch");
    b.type = "button";
    b.title = label + " " + value;
    b.style.background = value;
    b.dataset.color = value;
    b.addEventListener("click", () => {
      noteHtmlOnce(applyInlineStyle(view, "color", value));
      closeMenus();
    });
    row.appendChild(b);
  }
  colorMenu.appendChild(row);

  colorMenu.appendChild(el("span", "menu-label", "背景色"));
  const row2 = el("span", "swatches bg");
  for (const { label, value } of BG_COLORS) {
    const b = el("button", "swatch");
    b.type = "button";
    b.title = label + " " + value;
    b.style.background = value;
    b.dataset.bg = value;
    b.addEventListener("click", () => {
      noteHtmlOnce(applyInlineStyle(view, "background-color", value));
      closeMenus();
    });
    row2.appendChild(b);
  }
  colorMenu.appendChild(row2);

  colorMenu.appendChild(el("span", "menu-divider"));
  const clear = el("button", "menu-item", "清除字号和颜色");
  clear.type = "button";
  clear.addEventListener("click", () => { clearInlineStyle(view); closeMenus(); });
  colorMenu.appendChild(clear);
  colorMenu.appendChild(el("span", "menu-note", "同上，目标网站可能过滤掉"));
}

function closeMenus() {
  document.querySelectorAll(".menu").forEach((m) => (m.hidden = true));
  document.querySelectorAll("[data-menu]").forEach((b) => b.setAttribute("aria-expanded", "false"));
}

// 打开菜单前，把选区已有的样式打上勾
function syncMenuState(view) {
  const cur = currentStyle(view.state);
  const size = cur.get("font-size") || "";
  const color = cur.get("color") || "";
  const bg = cur.get("background-color") || "";
  document.querySelectorAll("[data-size]").forEach((b) =>
    b.setAttribute("aria-checked", String(b.dataset.size === size)));
  document.querySelectorAll("[data-color]").forEach((b) =>
    b.setAttribute("aria-checked", String(b.dataset.color === color)));
  document.querySelectorAll("[data-bg]").forEach((b) =>
    b.setAttribute("aria-checked", String(b.dataset.bg === bg)));
}

/* ------------------------------------------------------------------
   排版说明弹窗
   ------------------------------------------------------------------ */

function setupAbout() {
  const overlay = $("#overlay");
  const open = () => { overlay.hidden = false; $("#close-about").focus(); };
  const close = () => {
    overlay.hidden = true;
    if ($("#dont-show").checked) {
      try { localStorage.setItem(PREF_KEY, "1"); } catch {}
    }
  };
  $("#about").addEventListener("click", open);
  $("#close-about").addEventListener("click", close);
  overlay.addEventListener("mousedown", (e) => { if (e.target === overlay) close(); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !overlay.hidden) close();
  });

  // 第一次用的人先看一眼，勾了"不再提示"就不弹了
  let seen = null;
  try { seen = localStorage.getItem(PREF_KEY); } catch {}
  if (!seen) setTimeout(open, 700);
}

/* ------------------------------------------------------------------
   启动
   ------------------------------------------------------------------ */

const SAMPLE = `# 从这里开始

把光标移到任意一行，这行的 Markdown 符号会露出来给你改；移开就变回排版后的样子。

## 覆盖到什么程度

| 结构 | 所见即所得 | 目标网站兼容性 |
| :--- | :---: | :--- |
| 标题、粗斜体、列表 | 是 | 基本通用 |
| 表格、删除线、待办 | 是 | 多数支持（GFM） |
| 代码块 | 是 | 通用，高亮由对方决定 |
| 字号、颜色 | 是 | **很可能被过滤** |

点表格任意一格，光标会跳到源码里那个位置。

## 字号和颜色

Markdown 里没有这两样，工具栏写进正文的是一段 HTML。目标网站认不认全看它自己——
**正式用之前先发一篇测试稿**。详见右上角「排版说明」。

## 其余

选中文字按 **⌘B**，*斜体*、~~删除线~~、\`行内代码\` 都有快捷键。

- 减号开头是列表
- [ ] 待办可以直接点勾
- [x] 像这样

> 引用会带上左边那条竖线。

\`\`\`go
func main() {
    fmt.Println("代码块语言按需加载")
}
\`\`\`

图片只放链接，签名链接到期会自动变成"图片已过期"占位。

---

内容每两秒自动存到 \`data/document.md\`。
`;

const extensions = [
  history(),
  drawSelection(),
  dropCursor(),
  bracketMatching(),
  rectangularSelection(),
  crosshairCursor(),
  highlightSpecialChars(),
  EditorView.lineWrapping,
  placeholder("写点什么…"),
  markdown({ base: markdownLanguage, addKeymap: false, codeLanguages }),
  syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
  codeHighlighting,
  // 一个 compartment 只能在配置里出现一次，两个扩展合成一组
  liveCompartment.of([livePreview, tableView]),
  editorTheme,
  pasteHandler,
  Prec.high(keymap.of([
    { key: "Mod-b", run: CMDS.bold },
    { key: "Mod-i", run: CMDS.italic },
    { key: "Mod-k", run: CMDS.link },
    { key: "Mod-e", run: CMDS.inlinecode },
    { key: "Mod-Shift-x", run: CMDS.strike },
    { key: "Mod-Alt-1", run: CMDS.h1 },
    { key: "Mod-Alt-2", run: CMDS.h2 },
    { key: "Mod-Alt-3", run: CMDS.h3 },
    { key: "Mod-Shift-k", run: CMDS.codeblock },
    { key: "Enter", run: continueList },
  ])),
  keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
  EditorView.updateListener.of((u) => {
    if (!u.docChanged) return;
    updateCount(u.view);
    dirty = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => save(u.view), 2000);
  }),
];

(async function boot() {
  let doc = "";
  try {
    const res = await fetch("/api/doc");
    if (res.ok) doc = await res.text();
  } catch { /* 后端没起来也能用，只是不会保存 */ }
  if (!doc.trim()) doc = SAMPLE;

  const view = new EditorView({
    state: EditorState.create({ doc, extensions }),
    parent: $("#editor"),
  });
  window.__view = view;
  updateCount(view);
  // 图片会在页面挂着的时候悄悄过期，每分钟重算一次计数
  setInterval(() => updateCount(view), 60000);
  view.focus();

  // 工具栏
  buildMenus(view);
  setupAbout();

  $("#toolbar").addEventListener("click", (e) => {
    const cmdBtn = e.target.closest("[data-cmd]");
    if (cmdBtn) {
      const fn = CMDS[cmdBtn.dataset.cmd];
      if (fn) { fn(view); view.focus(); }
      return;
    }
    const menuBtn = e.target.closest("[data-menu]");
    if (menuBtn) {
      const menu = $("#menu-" + menuBtn.dataset.menu);
      const wasOpen = !menu.hidden;
      closeMenus();
      if (!wasOpen) {
        syncMenuState(view);
        menu.hidden = false;
        menuBtn.setAttribute("aria-expanded", "true");
      }
    }
  });

  document.addEventListener("mousedown", (e) => {
    if (!e.target.closest(".menu-host")) closeMenus();
  });

  $("#copy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(view.state.doc.toString());
      flash("已复制 Markdown");
    } catch { flash("浏览器拦截了复制"); }
  });

  $("#download").addEventListener("click", () => {
    const md = view.state.doc.toString();
    const title = (md.match(/^#\s+(.+)$/m) || [, "未命名"])[1].trim().slice(0, 40);
    const url = URL.createObjectURL(new Blob([md], { type: "text/markdown;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `${title}.md` });
    a.click();
    URL.revokeObjectURL(url);
  });

  let raw = false;
  $("#source").addEventListener("click", () => {
    raw = !raw;
    view.dispatch({ effects: liveCompartment.reconfigure(raw ? [] : [livePreview, tableView]) });
    document.body.classList.toggle("raw", raw);
    $("#source").setAttribute("aria-pressed", String(raw));
    view.focus();
  });

  // 关页面前尽量存一次
  window.addEventListener("beforeunload", (e) => {
    if (!dirty) return;
    navigator.sendBeacon?.("/api/doc", new Blob([view.state.doc.toString()], { type: "text/plain" }));
  });
  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") { e.preventDefault(); save(view); }
  });
})();
