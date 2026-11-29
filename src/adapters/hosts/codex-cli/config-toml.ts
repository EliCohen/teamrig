/**
 * Sets one boolean key in Codex CLI's `config.toml` by editing lines, so every other line, comment and table (the
 * person's settings, and the `[hooks.state]` trust Codex keeps there) stays exactly as it was. teamrig ships no TOML
 * library, and a parse and rewrite would drop the person's comments and layout.
 *
 * It reads the TOML the key can sit in: under its `[table]` header, as a dotted key at the root (`table.key = ...`),
 * with bare or quoted key words, beside multi-line strings that may hold lines looking like headers. An inline table
 * (`table = { ... }`) is refused, as the key cannot be added to it line by line.
 */

/** The new text, undefined when the file already reads so, or why it cannot be edited. */
export type TomlEdit = { readonly ok: true; readonly text: string | undefined } | { readonly ok: false; readonly problem: string };

const HEADER = /^\s*\[\s*([^[\]]+?)\s*\]\s*(?:#.*)?$/u;
const ARRAY_HEADER = /^\s*\[\[/u;
const KEY_LINE = /^(\s*)((?:[A-Za-z0-9_-]+|"[^"\n]*"|'[^'\n]*')(?:\s*\.\s*(?:[A-Za-z0-9_-]+|"[^"\n]*"|'[^'\n]*'))*)\s*=\s*(.*)$/u;
const KEY_WORD = /[A-Za-z0-9_-]+|"[^"\n]*"|'[^'\n]*'/gu;
const DELIMITERS = ['"""', "'''"] as const;
type Delimiter = (typeof DELIMITERS)[number];

/** A dotted key's words, unquoted: `a."b".c` is `a.b.c`, and `"C:\\x"` is `C:\x`, as TOML reads a basic string. */
function keyPath(written: string): string {
  return (written.match(KEY_WORD) ?? []).map((word) => (word.startsWith('"') ? basicText(word.slice(1, -1)) : word.startsWith("'") ? word.slice(1, -1) : word)).join('.');
}

const ESCAPED: Readonly<Record<string, string>> = { b: '\b', t: '\t', n: '\n', f: '\f', r: '\r', '"': '"', '\\': '\\' };

/** The text a basic string's body reads as: its escapes undone (`\uXXXX` too); an unknown escape is kept as written. */
function basicText(body: string): string {
  return body.replace(/\\(u[0-9A-Fa-f]{4}|U[0-9A-Fa-f]{8}|.)/gu, (whole, escape: string) => {
    if (escape.length > 1) return String.fromCodePoint(Number.parseInt(escape.slice(1), 16));
    return ESCAPED[escape] ?? whole;
  });
}

/**
 * A string as TOML writes it: a literal string (`'...'`, no escapes, so a Windows path reads as written) unless it
 * holds a quote or a control character, then a basic string with those escaped.
 */
export function tomlString(text: string): string {
  const chars = [...text];
  if (!chars.some((char) => char === "'" || isControl(char))) return `'${text}'`;
  const escaped = chars.map((char) => {
    if (char === '"' || char === '\\') return `\\${char}`;
    return isControl(char) ? `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}` : char;
  });
  return `"${escaped.join('')}"`;
}

/** Whether TOML refuses `char` unescaped in a string: a control character other than tab. */
function isControl(char: string): boolean {
  const code = char.charCodeAt(0);
  return (code < 0x20 && char !== '\t') || code === 0x7f;
}

/** A key word as TOML writes it: bare when it can be, else quoted. */
function tomlKey(word: string): string {
  return /^[A-Za-z0-9_-]+$/u.test(word) ? word : tomlString(word);
}

function count(line: string, delimiter: Delimiter): number {
  return line.split(delimiter).length - 1;
}

/** The multi-line string still open after `line`, given the one open before it. */
function openAfter(line: string, open: Delimiter | undefined): Delimiter | undefined {
  if (open !== undefined) {
    return count(line, open) % 2 === 1 ? undefined : open;
  }
  return DELIMITERS.find((delimiter) => count(line, delimiter) % 2 === 1);
}

interface Found {
  /** The `[table]` header's line, when there is one. */
  header: number | undefined;
  /** The first line holding a root dotted key into the table. */
  rootDotted: number | undefined;
  /** The first table header of any kind, where root keys end. */
  firstHeader: number | undefined;
  /** The line setting the key, with its indent and key as written. */
  key: { readonly line: number; readonly indent: string; readonly written: string; readonly value: string } | undefined;
  /** The text after `=` of a `table = { ... }` inline table, at the root or in a table above, when the file sets it so. */
  inline: string | undefined;
  /** The table above, not the root, whose dotted keys set keys of the table (`[a]` then `b.c = 1` for table `a.b`). */
  dottedAbove: string | undefined;
}

/** A `key = value` line as the walk meets it: where it is, how it was written, and its whole dotted path. */
interface KeyLine {
  readonly line: number;
  readonly indent: string;
  readonly written: string;
  readonly value: string;
  /** The table it sits under, `''` at the root. */
  readonly table: string;
  /** The table's path and the key's, joined: `[a]` then `b.c = 1` is `a.b.c`. */
  readonly path: string;
}

/** The table name an array of tables gives the keys under it, which no `[table]` path can equal. */
const ARRAY_TABLE = '[[array]]';

/**
 * Calls `header` for each table header and `key` for each key line, skipping the lines inside a multi-line string,
 * which may hold text that only looks like a header or a key.
 */
function walk(lines: readonly string[], header: (line: number, table: string) => void, key: (found: KeyLine) => void): void {
  let current = '';
  let open: Delimiter | undefined;
  lines.forEach((line, index) => {
    if (open !== undefined) {
      open = openAfter(line, open);
      return;
    }
    const named = ARRAY_HEADER.test(line) ? undefined : HEADER.exec(line);
    if (ARRAY_HEADER.test(line) || named !== null) {
      current = named?.[1] === undefined ? ARRAY_TABLE : keyPath(named[1]);
      header(index, current);
      return;
    }
    const pair = KEY_LINE.exec(line);
    if (pair !== null) {
      const [, indent = '', written = '', value = ''] = pair;
      const path = current === '' ? keyPath(written) : `${current}.${keyPath(written)}`;
      key({ line: index, indent, written, value, table: current, path });
    }
    open = openAfter(line, undefined);
  });
}

function scan(lines: readonly string[], table: string, key: string): Found {
  const found: Found = { header: undefined, rootDotted: undefined, firstHeader: undefined, key: undefined, inline: undefined, dottedAbove: undefined };
  const target = `${table}.${key}`;
  walk(
    lines,
    (index, current) => {
      found.firstHeader ??= index;
      if (current === table) found.header ??= index;
    },
    ({ line, indent, written, value, table: current, path }) => {
      if (path === target) found.key ??= { line, indent, written, value };
      if (path === table && value.trimStart().startsWith('{')) found.inline ??= value;
      if (current === '' && path.startsWith(`${table}.`)) found.rootDotted ??= line;
      if (current !== '' && current !== table && path.startsWith(`${table}.`)) found.dottedAbove ??= current;
    },
  );
  return found;
}

/**
 * Whether an inline table, `value` being its key line's text after `=`, may hold `key`: it names the key on that line,
 * or it does not close there (TOML 1.1 lets an inline table span lines), so the key may sit on a line after it.
 */
function inlineMayHold(value: string, key: string): boolean {
  return value.includes(key) || !closesOnLine(value);
}

/**
 * Whether the inline table `value` opens closes on its own line: every `{` met by a `}`, counting neither braces in a
 * quoted string nor those in a trailing comment. A string left open on the line reads as not closed, so a line it
 * cannot read fails closed.
 */
function closesOnLine(value: string): boolean {
  let depth = 0;
  for (let at = 0; at < value.length; at += 1) {
    const char = value[at];
    if (char === '#') break;
    if (char === '"' || char === "'") {
      const end = stringEnd(value, at);
      if (end === undefined) return false;
      at = end;
    } else if (char === '{') {
      depth += 1;
    } else if (char === '}') {
      depth -= 1;
    }
  }
  return depth <= 0;
}

/** The index of the quote closing the string `value` opens at `start`, or undefined when it does not close there. */
function stringEnd(value: string, start: number): number | undefined {
  const quote = value[start];
  for (let at = start + 1; at < value.length; at += 1) {
    if (quote === '"' && value[at] === '\\') at += 1;
    else if (value[at] === quote) return at;
  }
  return undefined;
}

/** Whether `value`, a key line's text after `=`, reads as the boolean `word`. */
function reads(value: string, word: string): boolean {
  return new RegExp(`^${word}(?:\\s|#|$)`, 'u').test(value);
}

/**
 * `text` with each `<prefix>.<name>.<rest>` key already written, for any `<name>`, set to `value` where it reads
 * otherwise; no key is added and every other line is kept. For a setting a named sub-table may set again over the
 * root one, such as Codex's `[profiles.<name>.features]` over `[features]`. An inline table under `prefix` that holds
 * the key's last word is refused, as its keys cannot be edited line by line.
 */
export function withBooleanKeyInEach(text: string, prefix: string, rest: string, value: boolean): TomlEdit {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/u);
  const word = String(value);
  const last = rest.split('.').at(-1) ?? rest;
  const edited = [...lines];
  let changed = false;
  let inline: string | undefined;
  walk(
    lines,
    () => undefined,
    ({ line, indent, written, value: current, path }) => {
      const under = path === prefix || path.startsWith(`${prefix}.`);
      if (under && current.trimStart().startsWith('{') && inlineMayHold(current, last)) inline ??= path;
      const name = path.startsWith(`${prefix}.`) && path.endsWith(`.${rest}`) ? path.slice(prefix.length + 1, -(rest.length + 1)) : '';
      if (name !== '' && !reads(current, word)) {
        edited[line] = `${indent}${written} = ${word}`;
        changed = true;
      }
    },
  );
  if (inline !== undefined) {
    return { ok: false, problem: `it sets ${inline} as an inline table that may hold ${last}, which teamrig cannot edit line by line: write it as a [${inline}] table, or set ${rest} = ${word} in it by hand` };
  }
  return { ok: true, text: changed ? edited.join(eol) : undefined };
}

/**
 * `text` with `table.key` set to `value` only where a line already sets it otherwise; the key is never added, every
 * other line is kept. For a file layered over another that holds the root setting, such as a Codex
 * `<name>.config.toml` profile over `config.toml`: a profile that sets nothing keeps the root's value. An inline
 * `table = { ... }` that may hold the key is refused, as its keys cannot be edited line by line.
 */
export function withBooleanKeyWhereSet(text: string, table: string, key: string, value: boolean): TomlEdit {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/u);
  const found = scan(lines, table, key);
  const word = String(value);
  if (found.key !== undefined) {
    if (reads(found.key.value, word)) return { ok: true, text: undefined };
    const edited = [...lines];
    edited[found.key.line] = `${found.key.indent}${found.key.written} = ${word}`;
    return { ok: true, text: edited.join(eol) };
  }
  if (found.inline !== undefined && inlineMayHold(found.inline, key)) {
    return { ok: false, problem: `it sets ${table} as an inline table that may hold ${key}, which teamrig cannot edit line by line: write it as a [${table}] table, or set ${key} = ${word} in it by hand` };
  }
  return { ok: true, text: undefined };
}

/** `text` with `table.key` set to `value`, every other line kept. */
export function withBooleanKey(text: string, table: string, key: string, value: boolean): TomlEdit {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/u);
  const found = scan(lines, table, key);
  const word = String(value);
  if (found.key !== undefined) {
    if (reads(found.key.value, word)) return { ok: true, text: undefined };
    const edited = [...lines];
    edited[found.key.line] = `${found.key.indent}${found.key.written} = ${word}`;
    return { ok: true, text: edited.join(eol) };
  }
  return withNewKey(lines, eol, found, [table], key, word);
}

/**
 * `lines` with `key = value` added to the table `parts` names, the key not being there yet: under its header, beside
 * its root dotted keys, or in a new table at the end. Refused where the table is set inline or by dotted keys of a
 * table above, as a new key or header there would set the table twice.
 */
function withNewKey(lines: readonly string[], eol: string, found: Found, parts: readonly string[], key: string, value: string): TomlEdit {
  const table = parts.join('.');
  const keyWritten = tomlKey(key);
  const tableWritten = parts.map(tomlKey).join('.');
  if (found.inline !== undefined) {
    return { ok: false, problem: `it sets ${table} as an inline table, which teamrig cannot add ${key} to line by line: set ${table}.${key} = ${value} in it by hand` };
  }
  const edited = [...lines];
  if (found.header !== undefined) {
    edited.splice(found.header + 1, 0, `${keyWritten} = ${value}`);
  } else if (found.rootDotted !== undefined) {
    edited.splice(found.rootDotted + 1, 0, `${tableWritten}.${keyWritten} = ${value}`);
  } else if (found.dottedAbove !== undefined) {
    return { ok: false, problem: `it sets keys of ${table} as dotted keys under [${found.dottedAbove}], which teamrig cannot add ${key} to line by line: set ${table}.${key} = ${value} there by hand` };
  } else {
    const ended = edited.at(-1) === '';
    if (ended) edited.pop();
    const empty = edited.length === 0 || (edited.length === 1 && edited[0] === '');
    return { ok: true, text: [...(empty ? [] : [...edited, '']), `[${tableWritten}]`, `${keyWritten} = ${value}`, ''].join(eol) };
  }
  return { ok: true, text: edited.join(eol) };
}

/** A string value's text, as TOML reads the value written after `=`; undefined when it is no one-line string. */
function stringValue(value: string): string | undefined {
  const at = value.trimStart();
  const quote = at.charAt(0);
  if ((quote !== '"' && quote !== "'") || at.startsWith('"""') || at.startsWith("'''")) return undefined;
  const end = stringEnd(at, 0);
  if (end === undefined || !/^\s*(?:#.*)?$/u.test(at.slice(end + 1))) return undefined;
  const body = at.slice(1, end);
  return quote === '"' ? basicText(body) : body;
}

/** The root key `key`'s string value, unquoted; undefined when the root sets no such key or sets it to no string. */
export function rootString(text: string, key: string): string | undefined {
  let found: string | undefined;
  walk(
    text.split(/\r?\n/u),
    () => undefined,
    ({ table, path, value }) => {
      if (table === '' && path === key) found ??= value;
    },
  );
  return found === undefined ? undefined : stringValue(found);
}

/** Whether the file sets anything in the table `parts` names, by its header, a sub-table or a key path. */
export function holdsTable(text: string, parts: readonly string[]): boolean {
  const table = parts.join('.');
  const within = (path: string): boolean => path === table || path.startsWith(`${table}.`);
  let holds = false;
  walk(
    text.split(/\r?\n/u),
    (_line, current) => {
      if (within(current)) holds = true;
    },
    ({ path }) => {
      if (within(path)) holds = true;
    },
  );
  return holds;
}

/** An array's string items as a line walk reads them, with where it closes, so an item can go in before the `]`. */
interface StringArray {
  readonly items: readonly string[];
  /** The line and column of the closing `]`. */
  readonly closeLine: number;
  readonly closeColumn: number;
  /** Whether a comma follows the last item, so a new item needs none before it. */
  readonly trailingComma: boolean;
}

/**
 * Reads the array opening at `lines[line]` column `column` (its `[`), across lines, with comments; undefined when it
 * holds anything but one-line strings (a number, a table, a nested array, a multi-line string) or never closes.
 */
function stringArray(lines: readonly string[], line: number, column: number): StringArray | undefined {
  const items: string[] = [];
  let expectItem = true;
  for (let at = line; at < lines.length; at += 1) {
    const text = lines[at] ?? '';
    for (let index = at === line ? column + 1 : 0; index < text.length; index += 1) {
      const char = text.charAt(index);
      if (char === ' ' || char === '\t') continue;
      if (char === '#') break;
      if (char === ']') return { items, closeLine: at, closeColumn: index, trailingComma: items.length > 0 && expectItem };
      if (char === ',') {
        if (expectItem) return undefined;
        expectItem = true;
        continue;
      }
      if (!expectItem || (char !== '"' && char !== "'") || text.startsWith(char.repeat(3), index)) return undefined;
      const end = stringEnd(text, index);
      if (end === undefined) return undefined;
      const body = text.slice(index + 1, end);
      items.push(char === '"' ? basicText(body) : body);
      expectItem = false;
      index = end;
    }
  }
  return undefined;
}

/** Options of a string-array edit. */
export interface ArrayEntryOptions {
  /** Whether the key is added where the file does not set it; else only an array already written is edited. */
  readonly add: boolean;
  /** Whether two entries name the same thing, such as two spellings of one Windows path; plain equality when left out. */
  readonly same?: (left: string, right: string) => boolean;
}

/**
 * `text` with `entry` in the string array `table.key`, the array's other items and every other line kept; undefined
 * when an item already names it. With `add`, a missing key is added as a one-item array. An array that holds anything
 * but one-line strings, or a key set to no array, is refused, as teamrig cannot add to it line by line.
 */
export function withStringInArray(text: string, table: string, key: string, entry: string, options: ArrayEntryOptions): TomlEdit {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/u);
  const found = scan(lines, table, key);
  const same = options.same ?? ((left: string, right: string): boolean => left === right);
  const written = tomlString(entry);
  if (found.key === undefined) {
    if (!options.add) return { ok: true, text: undefined };
    return withNewKey(lines, eol, found, table.split('.'), key, `[${written}]`);
  }
  const lineText = lines[found.key.line] ?? '';
  const column = lineText.length - found.key.value.length;
  const array = found.key.value.startsWith('[') ? stringArray(lines, found.key.line, column) : undefined;
  if (array === undefined) {
    return { ok: false, problem: `it sets ${table}.${key} to something other than a list of strings, which teamrig cannot add ${written} to line by line: add it by hand` };
  }
  if (array.items.some((item) => same(item, entry))) return { ok: true, text: undefined };
  const edited = [...lines];
  const close = edited[array.closeLine] ?? '';
  const before = array.items.length === 0 || array.trailingComma ? '' : ', ';
  edited[array.closeLine] = `${close.slice(0, array.closeColumn)}${before}${written}${close.slice(array.closeColumn)}`;
  return { ok: true, text: edited.join(eol) };
}

/**
 * `text` with the key `key` (written quoted when it must be, such as a path) of the table `parts` names set to the
 * string `value`, every other line kept; undefined when it already reads so. A key set to no string, such as a table
 * of its own, is refused, as teamrig would replace what the person wrote.
 */
export function withStringKey(text: string, parts: readonly string[], key: string, value: string): TomlEdit {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/u);
  const table = parts.join('.');
  const found = scan(lines, table, key);
  const written = tomlString(value);
  if (found.key === undefined) return withNewKey(lines, eol, found, parts, key, written);
  const current = stringValue(found.key.value);
  if (current === value) return { ok: true, text: undefined };
  if (current === undefined) {
    return { ok: false, problem: `it sets ${table}.${tomlKey(key)} to something other than a string, which teamrig cannot change line by line: set it to ${written} by hand` };
  }
  const edited = [...lines];
  edited[found.key.line] = `${found.key.indent}${found.key.written} = ${written}`;
  return { ok: true, text: edited.join(eol) };
}
