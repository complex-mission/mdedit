/**
 * 无头冒烟测试：node smoke-test.mjs
 * 1) 把光标依次放到文档每个位置，确认装饰构建不抛异常
 * 2) 打印渲染后的可见文本，肉眼确认符号该藏的藏了、该露的露了
 */
import { JSDOM } from "jsdom";
const dom = new JSDOM(`<!doctype html><html><body><div id="p"></div></body></html>`, { pretendToBeVisual: true });
for (const k of ["window","document","navigator","HTMLElement","Element","Node","Range","getComputedStyle",
                 "requestAnimationFrame","cancelAnimationFrame","DOMParser","MutationObserver","CustomEvent","Event"]) {
  try { if (dom.window[k] !== undefined) Object.defineProperty(globalThis,k,{value:dom.window[k],configurable:true,writable:true}); } catch {}
}
globalThis.ResizeObserver ||= class { observe(){} unobserve(){} disconnect(){} };

const { EditorView } = await import("@codemirror/view");
const { EditorState } = await import("@codemirror/state");
const { markdown, markdownLanguage } = await import("@codemirror/lang-markdown");
const { livePreview } = await import("./src/livePreview.js");
const { tableView } = await import("./src/tableView.js");

const doc = `# 标题一
## 标题二
段落有 **粗体**、*斜体*、~~删除线~~、\`代码\` 和 [链接](https://a.com)。
- 条目一
  - 嵌套条目
- [ ] 没做的
- [x] 做完的
1. 编号一
2. 编号二
> 引用第一行
> 引用第二行
---
![图说](https://a.com/x.png)
\`\`\`go
func main() {}
\`\`\`
| 列 A | 列 B |
| --- | ---: |
| 1 | 2 |`;

function view(cursor) {
  const v = new EditorView({
    state: EditorState.create({ doc, selection: { anchor: cursor },
      extensions: [markdown({ base: markdownLanguage }), livePreview, tableView] }),
    parent: document.getElementById("p"),
  });
  return v;
}

// --- 1. 崩溃测试 ---
const errs = [];
for (let i = 0; i <= doc.length; i++) {
  try { view(i).destroy(); } catch (e) { errs.push(`位置 ${i}: ${e.message}`); }
}
console.log(errs.length
  ? `❌ ${errs.length} 处报错：\n` + [...new Set(errs.map(e => e.split(": ")[1]))].join("\n")
  : `✅ ${doc.length + 1} 个光标位置全部通过`);

// --- 2. 渲染结果 ---
function show(cursor, label) {
  const v = view(cursor);
  const lines = Array.from(v.contentDOM.children).map(el =>
    el.classList.contains("cm-line")
      ? el.textContent.replace(/\u200b/g, "")
      : "〔表格已渲染: " + Array.from(el.querySelectorAll("th,td")).map(c => c.textContent).join(" / ") + "〕");
  v.destroy();
  console.log(`\n${label}`);
  lines.forEach((l, i) => console.log(`  ${String(i + 1).padStart(2)}| ${l || "·"}`));
}
show(doc.length, "光标在末尾 —— 除最后一行外都应是排版后的样子：");
show(doc.indexOf("段落") + 3, "光标在第 3 行 —— 只有第 3 行应还原出符号：");
