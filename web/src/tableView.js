import { StateField } from "@codemirror/state";
import { EditorView, Decoration, WidgetType } from "@codemirror/view";
import { syntaxTree } from "@codemirror/language";

/**
 * 表格是唯一需要「块级替换」的结构——要把好几行竖线源码换成一个真 <table>。
 *
 * 块级装饰不能由 ViewPlugin 提供（会抛 Block decorations may not be specified
 * via plugins），所以这里必须用 StateField。
 *
 * 光标落在表格范围内 → 什么都不做，显示原始竖线源码，方便改。
 * 光标在表格外   → 整块换成渲染好的表格。点表格任意单元格，光标会跳到源码里
 *                  对应的位置，表格随即变回源码——点哪儿改哪儿。
 */

/** 选区是否和 [from,to] 有交集 */
export function selectionTouches(state, from, to) {
  return state.selection.ranges.some((r) => r.to >= from && r.from <= to);
}

/** 按 | 切分一行，同时记录每个单元格在文档中的绝对位置 */
function splitCells(text, lineFrom) {
  const cells = [];
  let start = 0;
  while (start < text.length && /\s/.test(text[start])) start++;
  if (text[start] === "|") start++;

  let cur = start;
  for (let i = start; i <= text.length; i++) {
    const atEnd = i === text.length;
    if (atEnd || (text[i] === "|" && text[i - 1] !== "\\")) {
      const raw = text.slice(cur, i);
      // 把首尾空格剔掉，位置也跟着收缩，这样点击定位才准
      const lead = raw.length - raw.replace(/^\s+/, "").length;
      const trail = raw.length - raw.replace(/\s+$/, "").length;
      cells.push({
        text: raw.trim(),
        from: lineFrom + cur + lead,
        to: lineFrom + i - trail,
      });
      cur = i + 1;
      if (atEnd) break;
    }
  }
  // 行尾那个 | 会多切出一个空格子，去掉
  if (cells.length > 1 && cells[cells.length - 1].text === "" && /\|\s*$/.test(text)) cells.pop();
  return cells;
}

function parseTable(state, from, to) {
  const rows = [];
  let ln = state.doc.lineAt(from);
  while (true) {
    rows.push({ cells: splitCells(ln.text, ln.from), from: ln.from });
    if (ln.to >= to || ln.number >= state.doc.lines) break;
    ln = state.doc.line(ln.number + 1);
  }
  if (rows.length < 2) return null;

  // 第二行是对齐声明，不是数据
  const aligns = rows[1].cells.map((c) => {
    const t = c.text;
    if (/^:.*:$/.test(t)) return "center";
    if (/:$/.test(t)) return "right";
    if (/^:/.test(t)) return "left";
    return "";
  });
  return { head: rows[0], aligns, body: rows.slice(2) };
}

/* --- 单元格里的行内格式：手搓一个够用的小渲染器 --- */
const INLINE = /(`[^`]+`)|(\*\*[\s\S]+?\*\*)|(\*[^*]+\*)|(~~[\s\S]+?~~)|(!?\[[^\]]*\]\([^)]*\))/;

function renderInline(text, parent) {
  let rest = text;
  while (rest) {
    const m = INLINE.exec(rest);
    if (!m) { parent.appendChild(document.createTextNode(rest)); return; }
    if (m.index > 0) parent.appendChild(document.createTextNode(rest.slice(0, m.index)));
    const tok = m[0];
    let el;
    if (tok.startsWith("`")) {
      el = document.createElement("code");
      el.textContent = tok.slice(1, -1);
    } else if (tok.startsWith("**")) {
      el = document.createElement("strong");
      renderInline(tok.slice(2, -2), el);
    } else if (tok.startsWith("~~")) {
      el = document.createElement("del");
      renderInline(tok.slice(2, -2), el);
    } else if (tok.startsWith("![")) {
      const mm = /^!\[([^\]]*)\]\(([^)]*)\)$/.exec(tok);
      el = document.createElement("img");
      el.src = (mm && mm[2]) || "";
      el.alt = (mm && mm[1]) || "";
      el.className = "cm-md-cell-img";
    } else if (tok.startsWith("[")) {
      const mm = /^\[([^\]]*)\]\(([^)]*)\)$/.exec(tok);
      el = document.createElement("a");
      el.href = (mm && mm[2]) || "";
      el.target = "_blank";
      el.rel = "noopener";
      renderInline((mm && mm[1]) || "", el);
    } else {
      el = document.createElement("em");
      renderInline(tok.slice(1, -1), el);
    }
    parent.appendChild(el);
    rest = rest.slice(m.index + tok.length);
  }
}

class TableWidget extends WidgetType {
  constructor(src, data) { super(); this.src = src; this.data = data; }
  eq(o) { return o.src === this.src; }

  toDOM(view) {
    const { head, aligns, body } = this.data;
    const wrap = document.createElement("div");
    wrap.className = "cm-md-table-view";

    const table = document.createElement("table");
    const thead = document.createElement("thead");
    const tr = document.createElement("tr");
    head.cells.forEach((c, i) => {
      const th = document.createElement("th");
      if (aligns[i]) th.style.textAlign = aligns[i];
      th.dataset.pos = String(c.from);
      renderInline(c.text, th);
      tr.appendChild(th);
    });
    thead.appendChild(tr);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");
    body.forEach((row) => {
      const trow = document.createElement("tr");
      head.cells.forEach((_, i) => {
        const c = row.cells[i];
        const td = document.createElement("td");
        if (aligns[i]) td.style.textAlign = aligns[i];
        td.dataset.pos = String(c ? c.from : row.from);
        if (c) renderInline(c.text, td);
        trow.appendChild(td);
      });
      tbody.appendChild(trow);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);

    // 点哪个格子，光标就跳到源码里那个格子——表格随即变回竖线源码
    wrap.addEventListener("mousedown", (e) => {
      const cell = e.target.closest("th,td");
      if (!cell || e.target.tagName === "A") return;
      e.preventDefault();
      const pos = Number(cell.dataset.pos);
      if (Number.isFinite(pos)) {
        view.dispatch({ selection: { anchor: pos }, scrollIntoView: true });
        view.focus();
      }
    });

    return wrap;
  }

  ignoreEvent() { return false; }
}

function build(state) {
  const ranges = [];
  syntaxTree(state).iterate({
    enter: (node) => {
      if (node.name !== "Table") return;
      const from = node.from, to = node.to;
      if (selectionTouches(state, from, to)) return;   // 正在编辑，别挡着

      const data = parseTable(state, from, to);
      if (!data) return;
      const lineFrom = state.doc.lineAt(from).from;
      const lineTo = state.doc.lineAt(to).to;
      const src = state.doc.sliceString(lineFrom, lineTo);
      ranges.push(
        Decoration.replace({ widget: new TableWidget(src, data), block: true })
          .range(lineFrom, lineTo)
      );
    },
  });
  return Decoration.set(ranges, true);
}

export const tableView = StateField.define({
  create: (state) => build(state),
  update(value, tr) {
    if (tr.docChanged || tr.selection) return build(tr.state);
    return value;
  },
  provide: (f) => EditorView.decorations.from(f),
});
