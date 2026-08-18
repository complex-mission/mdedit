/**
 * 把一段 HTML 转成 Markdown。用于粘贴网页 / 飞书 / Word 内容时自动转换。
 * 只覆盖常见结构，遇到不认识的标签就穿透取子节点。
 */
export function htmlToMd(root) {
  const out = walk(root);
  return out
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  function kids(n) {
    return Array.from(n.childNodes).map(walk).join("");
  }

  function walk(n) {
    if (n.nodeType === 3) return n.nodeValue.replace(/\s+/g, " ");
    if (n.nodeType !== 1) return "";
    const tag = n.nodeName.toLowerCase();

    switch (tag) {
      case "script": case "style": case "noscript": case "head": return "";
      case "br": return "  \n";
      case "hr": return "\n\n---\n\n";

      case "h1": case "h2": case "h3": case "h4": case "h5": case "h6": {
        const t = kids(n).trim();
        return t ? `\n\n${"#".repeat(+tag[1])} ${t}\n\n` : "";
      }

      case "p": case "div": case "section": case "article": case "header": case "footer": {
        const t = kids(n).trim();
        return t ? `\n\n${t}\n\n` : "";
      }

      case "strong": case "b": {
        const t = kids(n).trim();
        return t ? `**${t}**` : "";
      }
      case "em": case "i": {
        const t = kids(n).trim();
        return t ? `*${t}*` : "";
      }
      case "del": case "s": case "strike": {
        const t = kids(n).trim();
        return t ? `~~${t}~~` : "";
      }

      case "code":
        if (n.closest && n.closest("pre")) return n.textContent;
        return "`" + n.textContent.trim() + "`";

      case "pre": {
        const lang = (n.querySelector("code")?.className || "").match(/language-([\w-]+)/)?.[1] || "";
        return `\n\n\`\`\`${lang}\n${n.textContent.replace(/\n+$/, "")}\n\`\`\`\n\n`;
      }

      case "blockquote":
        return "\n\n" + kids(n).trim().split("\n").map((l) => "> " + l).join("\n") + "\n\n";

      case "a": {
        const t = kids(n).trim();
        const href = n.getAttribute("href") || "";
        if (!t) return "";
        return href && !href.startsWith("javascript:") ? `[${t}](${href})` : t;
      }

      case "img": {
        const src = n.getAttribute("src") || "";
        if (!src || src.startsWith("data:")) return "";
        return `![${n.getAttribute("alt") || ""}](${src})`;
      }

      case "ul": case "ol": {
        const ordered = tag === "ol";
        const items = Array.from(n.children).filter((c) => c.nodeName.toLowerCase() === "li");
        const body = items
          .map((li, k) => {
            const marker = ordered ? `${k + 1}. ` : "- ";
            const inner = kids(li).trim();
            const [first, ...rest] = inner.split("\n");
            return marker + first + rest.map((l) => "\n  " + l).join("");
          })
          .join("\n");
        return body ? `\n\n${body}\n\n` : "";
      }
      case "li": return kids(n);

      case "table": {
        const rows = Array.from(n.querySelectorAll("tr"));
        if (!rows.length) return "";
        const cellsOf = (r) =>
          Array.from(r.children).map((c) => kids(c).replace(/\n/g, " ").replace(/\|/g, "\\|").trim());
        const head = cellsOf(rows[0]);
        let t = `\n\n| ${head.join(" | ")} |\n| ${head.map(() => "---").join(" | ")} |\n`;
        rows.slice(1).forEach((r) => {
          const cells = cellsOf(r);
          while (cells.length < head.length) cells.push("");
          t += `| ${cells.slice(0, head.length).join(" | ")} |\n`;
        });
        return t + "\n";
      }

      default: return kids(n);
    }
  }
}
