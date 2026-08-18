import { EditorView } from "@codemirror/view";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";

const ink = "#17251C";
const inkSoft = "#4F5F55";
const inkFaint = "#A3B4A9";
const paper = "#FBFDFB";
const rule = "#D9E5DC";
const ruleSoft = "#E9F2EB";
const accent = "#009245";
const accentDeep = "#007238";
const wash = "#EFF6F0";

const serif = `"Iowan Old Style","Palatino Linotype",Palatino,Georgia,"Songti SC","Noto Serif SC","Source Han Serif SC",serif`;
const mono = `ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono","PingFang SC",monospace`;

export const editorTheme = EditorView.theme({
  "&": {
    color: ink,
    backgroundColor: paper,
    fontSize: "17px",
    height: "100%",
  },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": {
    fontFamily: serif,
    lineHeight: "1.9",
    padding: "36px 0 45vh",
    overflowX: "hidden",
  },
  ".cm-content": {
    maxWidth: "720px",
    margin: "0 auto",
    padding: "0 24px",
    caretColor: accent,
  },
  ".cm-line": { padding: "0" },
  ".cm-cursor, .cm-dropCursor": { borderLeftWidth: "2px", borderLeftColor: accent },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": {
    backgroundColor: "#CBEEDA",
  },
  ".cm-placeholder": { color: inkFaint, fontStyle: "normal" },

  /* ---- 语法符号：光标所在行才显示，显示时压淡 ---- */
  ".cm-md-mark": { color: inkFaint, fontWeight: "normal", fontStyle: "normal" },

  /* ---- 标题 ---- */
  ".cm-md-h": { fontWeight: "600", lineHeight: "1.45" },
  ".cm-md-h1": { fontSize: "1.85em", marginTop: "0.9em", letterSpacing: "-0.01em" },
  ".cm-md-h2": { fontSize: "1.45em", marginTop: "0.8em" },
  ".cm-md-h3": { fontSize: "1.2em", marginTop: "0.7em" },
  ".cm-md-h4": { fontSize: "1.05em", marginTop: "0.6em" },
  ".cm-md-h5, .cm-md-h6": { fontSize: "1em", color: inkSoft },

  /* ---- 行内 ---- */
  ".cm-md-strong": { fontWeight: "700" },
  ".cm-md-em": { fontStyle: "italic" },
  ".cm-md-strike": { textDecoration: "line-through", color: inkFaint },
  ".cm-md-code": {
    fontFamily: mono,
    fontSize: "0.86em",
    backgroundColor: wash,
    borderRadius: "3px",
    padding: "0.1em 0.3em",
    border: `1px solid ${ruleSoft}`,
  },
  ".cm-md-link": { color: accentDeep, textDecoration: "underline", textUnderlineOffset: "3px" },

  /* ---- 代码块 ---- */
  ".cm-md-fence": {
    fontFamily: mono,
    fontSize: "0.85em",
    lineHeight: "1.7",
    backgroundColor: wash,
    borderLeft: `3px solid ${rule}`,
    paddingLeft: "14px !important",
    paddingRight: "14px",
  },

  /* ---- 引用 ---- */
  ".cm-md-quote": {
    borderLeft: `3px solid ${accent}`,
    paddingLeft: "16px !important",
    color: inkSoft,
    fontStyle: "normal",
  },

  /* ---- 列表 ---- */
  ".cm-md-bullet": { color: accent, display: "inline-block", width: "1em" },
  ".cm-md-check": {
    accentColor: accent,
    width: "0.95em",
    height: "0.95em",
    verticalAlign: "-0.1em",
    cursor: "pointer",
  },

  /* ---- 分隔线 ---- */
  ".cm-md-hr": {
    borderTop: `1px solid ${rule}`,
    height: "0",
    margin: "0.9em 0",
  },

  /* ---- 图片 ---- */
  ".cm-md-img": { display: "inline-block", maxWidth: "100%", position: "relative" },
  ".cm-md-img img": {
    maxWidth: "100%",
    borderRadius: "4px",
    display: "block",
    margin: "0.4em auto",
  },
  ".cm-md-img[data-state='loading'] img": { opacity: "0.35" },

  /* 快过期时的角标 */
  ".cm-md-img-badge": {
    position: "absolute",
    top: "0.9em",
    right: "0.5em",
    fontFamily: `-apple-system,"PingFang SC",sans-serif`,
    fontSize: "11px",
    lineHeight: "1",
    padding: "4px 7px",
    borderRadius: "3px",
    background: "rgba(23,37,28,0.72)",
    color: "#fff",
    pointerEvents: "none",
  },

  /* 过期 / 打不开时的占位 */
  ".cm-md-img-placeholder": {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    fontFamily: `-apple-system,"PingFang SC",sans-serif`,
    fontSize: "13px",
    lineHeight: "1.5",
    color: inkSoft,
    background: wash,
    border: `1px dashed ${rule}`,
    borderRadius: "5px",
    padding: "12px 14px",
    margin: "0.4em 0",
  },
  ".cm-md-img-title": { color: "#A9641E", fontWeight: "600", flex: "none" },
  ".cm-md-img-name": {
    flex: "1 1 auto",
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: inkFaint,
    fontSize: "12px",
  },
  ".cm-md-img-retry": {
    flex: "none",
    fontFamily: "inherit",
    fontSize: "12px",
    color: accentDeep,
    background: "#fff",
    border: `1px solid ${rule}`,
    borderRadius: "4px",
    padding: "4px 10px",
    cursor: "pointer",
  },
  ".cm-md-img-retry:hover": { borderColor: accent },
  ".cm-md-img-retry:disabled": { color: inkFaint, cursor: "default" },
  ".cm-md-img-error .cm-md-img-title": { color: "#C2483C" },

  /* ---- 代码块语言角标 ---- */
  ".cm-md-lang": {
    display: "block",
    fontFamily: `-apple-system,"PingFang SC",sans-serif`,
    fontSize: "10px",
    letterSpacing: "0.08em",
    color: inkFaint,
    textAlign: "right",
    lineHeight: "1.6",
  },

  /* ---- 表格：光标在里面时显示的源码样式 ---- */
  ".cm-md-table": { fontFamily: mono, fontSize: "0.85em", lineHeight: "1.75" },
  ".cm-md-th": { fontWeight: "700" },

  /* ---- 表格：光标在外时渲染成真表格 ---- */
  ".cm-md-table-view": { margin: "1.1em 0", overflowX: "auto" },
  ".cm-md-table-view table": {
    borderCollapse: "collapse",
    width: "100%",
    fontSize: "0.92em",
    lineHeight: "1.7",
  },
  ".cm-md-table-view th, .cm-md-table-view td": {
    border: `1px solid ${rule}`,
    padding: "0.45em 0.8em",
    textAlign: "left",
    verticalAlign: "top",
  },
  ".cm-md-table-view th": { background: wash, fontWeight: "700" },
  ".cm-md-table-view tr:hover td": { background: "#F7FBF8" },
  ".cm-md-table-view code": {
    fontFamily: mono,
    fontSize: "0.85em",
    background: wash,
    borderRadius: "3px",
    padding: "0.1em 0.3em",
  },
  ".cm-md-table-view a": { color: accentDeep },
  ".cm-md-cell-img": { maxHeight: "3em", verticalAlign: "middle" },
}, { dark: false });

/* 代码高亮配色：跟正文一套色，不用花花绿绿那种 */
const codeHighlight = HighlightStyle.define([
  { tag: [t.keyword, t.moduleKeyword, t.controlKeyword], color: "#007A3B", fontWeight: "600" },
  { tag: [t.string, t.special(t.string), t.regexp], color: "#A45E24" },
  { tag: [t.comment, t.lineComment, t.blockComment], color: "#94A79A", fontStyle: "italic" },
  { tag: [t.number, t.bool, t.null, t.atom], color: "#7C4FA6" },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: "#176E8F" },
  { tag: [t.typeName, t.className, t.namespace], color: "#176E8F", fontWeight: "600" },
  { tag: [t.propertyName, t.attributeName], color: "#3E5045" },
  { tag: [t.operator, t.punctuation, t.separator, t.bracket], color: "#8CA093" },
  { tag: [t.tagName], color: "#007A3B" },
  { tag: [t.definition(t.variableName), t.definition(t.propertyName)], color: "#17251C" },
  { tag: [t.meta, t.processingInstruction], color: "#8CA093" },
  { tag: [t.invalid], color: "#C2483C" },
]);

export const codeHighlighting = syntaxHighlighting(codeHighlight);
