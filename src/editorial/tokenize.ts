/**
 * A small, dependency-free tokenizer for code listings. It marks comments, strings, numbers and
 * keywords, and in markup the tag names, attribute names and character references, which is as much
 * colour as an editorial listing wants. It never evaluates anything.
 */
export type CodeTokenKind =
  | "plain"
  | "comment"
  | "string"
  | "number"
  | "keyword"
  /** An element's name in HTML, SVG, XML or JSX. */
  | "tag"
  /** A name given a value: an attribute or JSX prop, a CSS property or a JSON key. */
  | "attr"
  /** A character reference in markup, such as `&amp;`. */
  | "entity";
export interface CodeToken {
  readonly kind: CodeTokenKind;
  readonly text: string;
}

interface Grammar {
  readonly line: readonly string[];
  readonly block?: readonly [open: string, close: string];
  readonly quotes: readonly string[];
  readonly triple?: boolean;
  readonly keywords: ReadonlySet<string>;
  /** `#` starts a comment only at the start of a line or after a space (`$#`, `url#fragment`). */
  readonly spacedComment?: boolean;
  /** `{ from: 1 }` is a property name, not the keyword. */
  readonly objectKeys?: boolean;
  /** `/…/flags` after an operator is a regular expression. */
  readonly regex?: boolean;
  /** `@"…"` runs across lines and escapes a quote by doubling it. */
  readonly verbatim?: boolean;
  /** A string followed by `:` is a key (JSON). */
  readonly keys?: boolean;
  /** `color:` in a declaration is a property name, and `@media` an at-rule (CSS). */
  readonly properties?: boolean;
}

const words = (list: string) => new Set(list.split(" ").filter(Boolean));
const SCRIPT = words(
  "as async await break case catch class const continue default delete do else enum export extends false finally for from function if implements import in instanceof interface let new null of private protected public readonly return satisfies static super switch this throw true try type typeof undefined var void while yield",
);
const GRAMMARS: Record<string, Grammar> = {
  script: {
    line: ["//"],
    block: ["/*", "*/"],
    quotes: ['"', "'", "`"],
    keywords: SCRIPT,
    objectKeys: true,
    regex: true,
  },
  json: { line: [], quotes: ['"'], keywords: words("true false null"), keys: true },
  python: {
    line: ["#"],
    quotes: ['"', "'"],
    triple: true,
    keywords: words(
      "and as assert async await break class continue def del elif else except False finally for from global if import in is lambda None nonlocal not or pass raise return True try while with yield self",
    ),
  },
  shell: {
    line: ["#"],
    spacedComment: true,
    quotes: ['"', "'"],
    keywords: words("if then else elif fi for while do done case esac in function return export"),
  },
  csharp: {
    line: ["//"],
    block: ["/*", "*/"],
    quotes: ['"', "'"],
    verbatim: true,
    keywords: words(
      "abstract as async await base bool break byte case catch char class const continue decimal default delegate do double else enum event false finally float for foreach goto if in int interface internal is lock long nameof namespace new null object operator out override params partial private protected public readonly record ref return sealed short static string struct switch this throw true try typeof uint ulong using var virtual void when where while yield",
    ),
  },
  swift: {
    line: ["//"],
    block: ["/*", "*/"],
    quotes: ['"'],
    triple: true,
    keywords: words(
      "as async await break case catch class continue default defer do else enum extension false final for func guard if import in init let nil private protocol public return self static struct switch throw throws true try var where while",
    ),
  },
  css: {
    line: [],
    block: ["/*", "*/"],
    quotes: ['"', "'"],
    keywords: words(""),
    properties: true,
  },
  yaml: {
    line: ["#"],
    spacedComment: true,
    quotes: ['"', "'"],
    keywords: words("true false null yes no"),
  },
  toml: { line: ["#"], quotes: ['"', "'"], triple: true, keywords: words("true false") },
  text: { line: [], quotes: [], keywords: words("") },
};
const ALIASES: Record<string, string> = {
  js: "script",
  jsx: "script",
  ts: "script",
  tsx: "script",
  mjs: "script",
  javascript: "script",
  typescript: "script",
  jsonc: "script",
  py: "python",
  sh: "shell",
  bash: "shell",
  zsh: "shell",
  cs: "csharp",
  yml: "yaml",
  html: "markup",
  htm: "markup",
  xhtml: "markup",
  xml: "markup",
  svg: "markup",
  md: "markdown",
  markdown: "markdown",
};
/** Script languages that may hold JSX. */
const JSX = new Set(["tsx", "jsx"]);

const IDENT = /[A-Za-z_$][\w$]*/y;
const NUMBER = /(?:0[xX][\da-fA-F_]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?)/y;
const TAG_NAME = /[A-Za-z][\w:.-]*/y;
const JSX_NAME = /[A-Za-z_$][\w$:.-]*/y;
const ATTR_NAME = /[^\s"'<>/={}]+/y;
const UNQUOTED = /[^\s"'=<>`]+/y;
const ENTITY = /&(?:#\d+|#[xX][\da-fA-F]+|[A-Za-z][A-Za-z\d]*);/y;
const CSS_PROPERTY = /-{0,2}[A-Za-z_][\w-]*/y;
const AT_RULE = /@[A-Za-z][\w-]*/y;

// Not `<` or `>`: in markup, `</p>` is far more common than a regex after a comparison.
const REGEX_AFTER = new Set("(,=:[!&|?{};+-*%~^".split(""));
const REGEX_AFTER_WORD = new Set([
  "return",
  "typeof",
  "case",
  "in",
  "of",
  "void",
  "throw",
  "yield",
]);
/** Where JSX may start: after these, `<` can't be a comparison or a type argument. */
const JSX_AFTER = new Set("(,=:?&|{};[!>".split(""));
const JSX_AFTER_WORD = new Set(["return", "yield", "default", "case"]);

type Push = (kind: CodeTokenKind, text: string) => void;

const sticky = (pattern: RegExp, code: string, at: number) => {
  pattern.lastIndex = at;
  return pattern.exec(code)?.[0] ?? "";
};

/** Where a regular expression literal starting at `start` ends, or -1 if this `/` is division. */
function regexEnd(code: string, start: number): number {
  let inClass = false;
  for (let j = start + 1; j < code.length; j += 1) {
    const char = code[j]!;
    if (char === "\n") return -1;
    if (char === "\\") j += 1;
    else if (char === "[") inClass = true;
    else if (char === "]") inClass = false;
    else if (char === "/" && !inClass) {
      if (j === start + 1) return -1;
      let end = j + 1;
      while (end < code.length && /[a-z]/.test(code[end]!)) end += 1;
      return end;
    }
  }
  return -1;
}

/** Whether the CSS from `at` reaches `;`, `}` or the end before a `{`, skipping strings. */
function declares(code: string, at: number): boolean {
  for (let j = at; j < code.length; j += 1) {
    const char = code[j]!;
    if (char === '"' || char === "'") {
      j += 1;
      while (j < code.length && code[j] !== char && code[j] !== "\n") j += code[j] === "\\" ? 2 : 1;
    } else if (char === "{") return false;
    else if (char === ";" || char === "}") return true;
  }
  return true;
}

/** Just past the `}` that closes the `{` at `start`, skipping strings and comments, or -1. */
function braceEnd(code: string, start: number): number {
  let depth = 0;
  for (let j = start; j < code.length; j += 1) {
    const char = code[j]!;
    if (char === '"' || char === "'" || char === "`") {
      j += 1;
      while (j < code.length && code[j] !== char) j += code[j] === "\\" ? 2 : 1;
    } else if (code.startsWith("//", j)) {
      const end = code.indexOf("\n", j);
      j = end === -1 ? code.length : end;
    } else if (code.startsWith("/*", j)) {
      const end = code.indexOf("*/", j + 2);
      j = end === -1 ? code.length : end + 1;
    } else if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) return j + 1;
    }
  }
  return -1;
}

interface Tag {
  readonly end: number;
  readonly name: string;
  readonly closing: boolean;
  readonly selfClosing: boolean;
  readonly tokens: readonly CodeToken[];
}

/**
 * Reads the tag that starts with the `<` at `start`, or returns null when it isn't a whole, well
 * formed tag, so the `<` stays text. In JSX a value may be an expression in braces.
 */
function readTag(code: string, start: number, jsx: boolean): Tag | null {
  const tokens: CodeToken[] = [];
  const add = (kind: CodeTokenKind, text: string) => {
    if (text) tokens.push({ kind, text });
  };
  let i = start + 1;
  const closing = code[i] === "/";
  const mark = !jsx && !closing && (code[i] === "!" || code[i] === "?") ? code[i]! : "";
  if (closing || mark) i += 1;
  add("plain", code.slice(start, i));
  const name = sticky(jsx ? JSX_NAME : TAG_NAME, code, i);
  if (!name && !(jsx && (code[i] === ">" || (closing && code[i] === ">")))) return null;
  add("tag", name);
  i += name.length;
  for (;;) {
    const space = sticky(/\s*/y, code, i);
    add("plain", space);
    i += space.length;
    if (i >= code.length) return null;
    const rest = code.slice(i, i + 2);
    if (code[i] === ">" || rest === "/>" || (mark === "?" && rest === "?>")) {
      const close = code[i] === ">" ? ">" : rest;
      add("plain", close);
      const selfClosing = close !== ">" || mark !== "";
      return { end: i + close.length, name, closing, selfClosing, tokens };
    }
    if (closing) return null;
    if (jsx && code[i] === "{") {
      const end = braceEnd(code, i);
      if (end === -1) return null;
      add("plain", "{");
      lexScript(code.slice(i + 1, end - 1), GRAMMARS.script!, true, (kind, text) =>
        add(kind, text),
      );
      add("plain", "}");
      i = end;
      continue;
    }
    const attr = sticky(jsx ? JSX_NAME : ATTR_NAME, code, i);
    if (!attr) return null;
    add("attr", attr);
    i += attr.length;
    const equals = sticky(/\s*=\s*/y, code, i);
    if (!equals) continue;
    add("plain", equals);
    i += equals.length;
    const quote = code[i];
    if (quote === '"' || quote === "'") {
      const end = code.indexOf(quote, i + 1);
      if (end === -1) return null;
      add("string", code.slice(i, end + 1));
      i = end + 1;
    } else if (jsx && quote === "{") {
      const end = braceEnd(code, i);
      if (end === -1) return null;
      add("plain", "{");
      lexScript(code.slice(i + 1, end - 1), GRAMMARS.script!, true, (kind, text) =>
        add(kind, text),
      );
      add("plain", "}");
      i = end;
    } else {
      const value = jsx ? "" : sticky(UNQUOTED, code, i);
      if (!value) return null;
      add("string", value);
      i += value.length;
    }
  }
}

/**
 * JSX from the `<` at `start` to the end of its element: the tag, then its children (text, braced
 * expressions and nested elements) up to the matching closing tag. Returns where it ends, or -1
 * when the `<` does not start an element.
 */
function lexJsx(code: string, start: number, push: Push): number {
  const open = readTag(code, start, true);
  // `<T extends X>(v: T) => v` is a generic arrow function, not an element.
  if (!open || open.closing || (!open.selfClosing && code[open.end] === "(")) return -1;
  open.tokens.forEach((token) => push(token.kind, token.text));
  if (open.selfClosing) return open.end;
  let depth = 1;
  let i = open.end;
  while (i < code.length) {
    if (code[i] === "{") {
      const end = braceEnd(code, i);
      if (end !== -1) {
        push("plain", "{");
        lexScript(code.slice(i + 1, end - 1), GRAMMARS.script!, true, push);
        push("plain", "}");
        i = end;
        continue;
      }
    }
    const tag = code[i] === "<" ? readTag(code, i, true) : null;
    if (tag) {
      tag.tokens.forEach((token) => push(token.kind, token.text));
      i = tag.end;
      if (tag.closing) depth -= 1;
      else if (!tag.selfClosing) depth += 1;
      if (depth === 0) return i;
      continue;
    }
    push("plain", code[i]!);
    i += 1;
  }
  return i;
}

/** The comment, string, number and keyword pass that every script-like grammar shares. */
function lexScript(code: string, grammar: Grammar, jsx: boolean, push: Push): void {
  /** The last character before `at` that is not a space or tab, and the word it ends, if any. */
  const before = (at: number) => {
    let j = at - 1;
    while (j >= 0 && (code[j] === " " || code[j] === "\t")) j -= 1;
    if (j < 0) return { char: "", word: "" };
    let k = j;
    while (k >= 0 && /[\w$]/.test(code[k]!)) k -= 1;
    return { char: code[j]!, word: code.slice(k + 1, j + 1) };
  };
  const after = (at: number) => {
    let j = at;
    while (j < code.length && (code[j] === " " || code[j] === "\t")) j += 1;
    return code[j] ?? "";
  };
  let i = 0;
  while (i < code.length) {
    if (jsx && code[i] === "<") {
      const { char, word } = before(i);
      const opens = char === "" || char === "\n" || JSX_AFTER.has(char) || JSX_AFTER_WORD.has(word);
      const stop = opens ? lexJsx(code, i, push) : -1;
      if (stop !== -1) {
        i = stop;
        continue;
      }
    }
    const lineComment = grammar.line.find((mark) => code.startsWith(mark, i));
    const spaced = i === 0 || /\s/.test(code[i - 1]!);
    if (lineComment && (!grammar.spacedComment || spaced)) {
      const end = code.indexOf("\n", i);
      const stop = end === -1 ? code.length : end;
      push("comment", code.slice(i, stop));
      i = stop;
      continue;
    }
    if (grammar.block && code.startsWith(grammar.block[0], i)) {
      const end = code.indexOf(grammar.block[1], i + grammar.block[0].length);
      const stop = end === -1 ? code.length : end + grammar.block[1].length;
      push("comment", code.slice(i, stop));
      i = stop;
      continue;
    }
    if (grammar.verbatim && code.startsWith('@"', i)) {
      let j = i + 2;
      while (j < code.length) {
        if (code[j] === '"' && code[j + 1] === '"') j += 2;
        else if (code[j] === '"') break;
        else j += 1;
      }
      const stop = Math.min(code.length, j + 1);
      push("string", code.slice(i, stop));
      i = stop;
      continue;
    }
    if (grammar.regex && code[i] === "/") {
      const { char, word } = before(i);
      const opens =
        char === "" || char === "\n" || REGEX_AFTER.has(char) || REGEX_AFTER_WORD.has(word);
      const stop = opens ? regexEnd(code, i) : -1;
      if (stop !== -1) {
        push("string", code.slice(i, stop));
        i = stop;
        continue;
      }
    }
    const quote = grammar.quotes.find((mark) => code.startsWith(mark, i));
    if (quote) {
      const triple = grammar.triple && code.startsWith(quote.repeat(3), i) ? quote.repeat(3) : null;
      const close = triple ?? quote;
      const multiline = Boolean(triple) || quote === "`";
      let j = i + close.length;
      let closed = false;
      while (j < code.length) {
        if (code[j] === "\\") j += 2;
        else if (code.startsWith(close, j)) {
          closed = true;
          break;
        } else if (!multiline && code[j] === "\n") break;
        else j += 1;
      }
      // A quote that never closes on its line is an apostrophe in prose or markup, not a string.
      if (!closed && !multiline) {
        push("plain", quote);
        i += quote.length;
        continue;
      }
      const stop = Math.min(code.length, closed ? j + close.length : j);
      push(grammar.keys && after(stop) === ":" ? "attr" : "string", code.slice(i, stop));
      i = stop;
      continue;
    }
    if (grammar.properties) {
      const rule = code[i] === "@" ? sticky(AT_RULE, code, i) : "";
      if (rule) {
        push("keyword", rule);
        i += rule.length;
        continue;
      }
      const name = /[\w-]/.test(code[i - 1] ?? "") ? "" : sticky(CSS_PROPERTY, code, i);
      const prev = name ? before(i).char : "";
      // A declaration starts a line or follows `{` or `;`, and its value ends before any `{`:
      // `a:hover {` is a selector.
      if (
        name &&
        after(i + name.length) === ":" &&
        (prev === "" || prev === "\n" || prev === "{" || prev === ";") &&
        declares(code, i + name.length)
      ) {
        push("attr", name);
        i += name.length;
        continue;
      }
    }
    IDENT.lastIndex = i;
    const ident = IDENT.exec(code);
    if (ident) {
      const word = ident[0];
      let keyword = grammar.keywords.has(word);
      if (keyword) {
        const prev = before(i).char;
        // `z.enum(…)` and `{ from: 1 }` use the word as a name.
        const member = prev === "." && code[i - 2] !== ".";
        const objectKey =
          grammar.objectKeys === true &&
          word !== "default" &&
          after(i + word.length) === ":" &&
          (prev === "{" || prev === "," || prev === "\n" || prev === "");
        if (member || objectKey) keyword = false;
      }
      push(keyword ? "keyword" : "plain", word);
      i += word.length;
      continue;
    }
    NUMBER.lastIndex = i;
    const number = NUMBER.exec(code);
    if (number) {
      push("number", number[0]);
      i += number[0].length;
      continue;
    }
    push("plain", code[i]!);
    i += 1;
  }
}

/**
 * HTML, SVG and XML: comments, tags, attributes and character references. `style` and `script`
 * elements are read as CSS and script. Markdown adds headings, code spans, fenced code (read in
 * its own language) and link targets, around the same markup.
 */
function lexMarkup(code: string, markdown: boolean, push: Push): void {
  let i = 0;
  while (i < code.length) {
    const lineStart = i === 0 || code[i - 1] === "\n";
    if (code.startsWith("<!--", i)) {
      const end = code.indexOf("-->", i + 4);
      const stop = end === -1 ? code.length : end + 3;
      push("comment", code.slice(i, stop));
      i = stop;
      continue;
    }
    if (code[i] === "<") {
      const tag = readTag(code, i, false);
      if (tag) {
        tag.tokens.forEach((token) => push(token.kind, token.text));
        i = tag.end;
        const inner = tag.name.toLowerCase();
        if (!tag.closing && !tag.selfClosing && (inner === "style" || inner === "script")) {
          const close = code.toLowerCase().indexOf(`</${inner}`, i);
          const stop = close === -1 ? code.length : close;
          lexScript(
            code.slice(i, stop),
            GRAMMARS[inner === "style" ? "css" : "script"]!,
            false,
            push,
          );
          i = stop;
        }
        continue;
      }
    }
    const entity = code[i] === "&" ? sticky(ENTITY, code, i) : "";
    if (entity) {
      push("entity", entity);
      i += entity.length;
      continue;
    }
    if (markdown) {
      const lineEnd = code.indexOf("\n", i) === -1 ? code.length : code.indexOf("\n", i);
      const fence = lineStart ? sticky(/(`{3,}|~{3,})[^\n]*/y, code, i) : "";
      if (fence) {
        const mark = fence.match(/^(`+|~+)/)![0];
        const language = fence.slice(mark.length).trim().split(/\s/)[0] ?? "";
        push("plain", fence);
        const from = i + fence.length + 1;
        const closer = new RegExp(`^${mark[0] === "`" ? "`" : "~"}{${mark.length},}\\s*$`, "m");
        const found = closer.exec(code.slice(from));
        const stop = found ? from + found.index : code.length;
        if (from > stop) {
          i += fence.length;
          continue;
        }
        push("plain", code.slice(i + fence.length, from));
        lex(code.slice(from, stop), language || "text", push);
        // The closing fence is text, so it can't open another block.
        const closing = found?.[0] ?? "";
        push("plain", closing);
        i = stop + closing.length;
        continue;
      }
      const heading = lineStart ? sticky(/#{1,6}(?=\s|$)/y, code, i) : "";
      if (heading) {
        push("keyword", code.slice(i, lineEnd));
        i = lineEnd;
        continue;
      }
      if (code[i] === "`") {
        const ticks = sticky(/`+/y, code, i);
        const end = code.indexOf(ticks, i + ticks.length);
        if (end !== -1 && end < lineEnd) {
          push("string", code.slice(i, end + ticks.length));
          i = end + ticks.length;
          continue;
        }
        push("plain", ticks);
        i += ticks.length;
        continue;
      }
      if (code.startsWith("](", i)) {
        const end = code.indexOf(")", i + 2);
        if (end !== -1 && end < lineEnd) {
          push("plain", "](");
          push("string", code.slice(i + 2, end));
          push("plain", ")");
          i = end + 1;
          continue;
        }
      }
    }
    push("plain", code[i]!);
    i += 1;
  }
}

function lex(code: string, language: string, push: Push): void {
  const key = language.toLowerCase();
  const name = ALIASES[key] ?? key;
  if (name === "markup" || name === "markdown") lexMarkup(code, name === "markdown", push);
  else lexScript(code, GRAMMARS[name] ?? GRAMMARS.text!, JSX.has(key), push);
}

/** Split source into lines of tokens. Unknown languages render as plain text. */
export function tokenizeCode(source: string, language = "text"): CodeToken[][] {
  const code = source.replace(/\r\n?/g, "\n");
  const tokens: CodeToken[] = [];
  lex(code, language, (kind, text) => {
    if (!text) return;
    const last = tokens.at(-1);
    if (last && last.kind === kind) tokens[tokens.length - 1] = { kind, text: last.text + text };
    else tokens.push({ kind, text });
  });
  const lines: CodeToken[][] = [[]];
  for (const token of tokens) {
    const parts = token.text.split("\n");
    parts.forEach((part, index) => {
      if (index > 0) lines.push([]);
      if (part) lines.at(-1)!.push({ kind: token.kind, text: part });
    });
  }
  return lines;
}
