import { LanguageDescription, StreamLanguage } from "@codemirror/language";

/**
 * 代码块的语言支持。
 *
 * 用的是 LanguageDescription + 动态 import：只有文档里真出现了某个语言的代码块，
 * 对应的解析器才会被下载。打包时 esbuild 的 --splitting 会把它们拆成独立文件，
 * 主包不会因为多了十几个语言而变胖。
 *
 * 别改成 `import { languages } from "@codemirror/language-data"`——那个是全量清单，
 * 会把上百种语言全打进来。
 */

const lang = (name, alias, load) =>
  LanguageDescription.of({ name, alias, load });

export const codeLanguages = [
  lang("JavaScript", ["js", "jsx", "node"], () =>
    import("@codemirror/lang-javascript").then((m) => m.javascript({ jsx: true }))),
  lang("TypeScript", ["ts", "tsx"], () =>
    import("@codemirror/lang-javascript").then((m) => m.javascript({ jsx: true, typescript: true }))),
  lang("Python", ["py", "python3"], () =>
    import("@codemirror/lang-python").then((m) => m.python())),
  lang("Go", ["golang"], () =>
    import("@codemirror/lang-go").then((m) => m.go())),
  lang("Rust", ["rs"], () =>
    import("@codemirror/lang-rust").then((m) => m.rust())),
  lang("Java", [], () =>
    import("@codemirror/lang-java").then((m) => m.java())),
  lang("C++", ["cpp", "c", "cc", "h"], () =>
    import("@codemirror/lang-cpp").then((m) => m.cpp())),
  lang("PHP", [], () =>
    import("@codemirror/lang-php").then((m) => m.php())),
  lang("HTML", ["htm", "vue"], () =>
    import("@codemirror/lang-html").then((m) => m.html())),
  lang("CSS", ["scss", "less"], () =>
    import("@codemirror/lang-css").then((m) => m.css())),
  lang("JSON", [], () =>
    import("@codemirror/lang-json").then((m) => m.json())),
  lang("SQL", ["mysql", "postgres", "postgresql", "sqlite"], () =>
    import("@codemirror/lang-sql").then((m) => m.sql())),
  lang("YAML", ["yml"], () =>
    import("@codemirror/lang-yaml").then((m) => m.yaml())),
  lang("Shell", ["sh", "bash", "zsh", "console", "shell-session"], () =>
    import("@codemirror/legacy-modes/mode/shell").then((m) => StreamLanguage.define(m.shell))),
  lang("Dockerfile", ["docker"], () =>
    import("@codemirror/legacy-modes/mode/dockerfile").then((m) => StreamLanguage.define(m.dockerFile))),
  lang("Nginx", [], () =>
    import("@codemirror/legacy-modes/mode/nginx").then((m) => StreamLanguage.define(m.nginx))),
  lang("TOML", [], () =>
    import("@codemirror/legacy-modes/mode/toml").then((m) => StreamLanguage.define(m.toml))),
  lang("Diff", ["patch"], () =>
    import("@codemirror/legacy-modes/mode/diff").then((m) => StreamLanguage.define(m.diff))),
];
