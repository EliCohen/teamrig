import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { holdsTable, rootString, tomlString, withBooleanKey, withBooleanKeyInEach, withBooleanKeyWhereSet, withStringInArray, withStringKey, type TomlEdit } from './config-toml.ts';

function off(text: string): TomlEdit {
  return withBooleanKey(text, 'features', 'unified_exec_tty', false);
}

function edited(text: string): string {
  const answer = off(text);
  assert.ok(answer.ok, JSON.stringify(answer));
  assert.notEqual(answer.text, undefined, 'the text changes');
  return answer.text ?? '';
}

const TRUST = ['[hooks.state]', '"abc123" = { trusted = true }', ''].join('\n');

describe("Codex CLI's config.toml: one boolean key set by lines", () => {
  it('writes a new table into an empty or missing file', () => {
    assert.equal(edited(''), '[features]\nunified_exec_tty = false\n');
  });

  it("appends the table after the person's lines, keeping each of them and the hooks trust", () => {
    const text = ['# mine', 'model = "gpt-5"', '', TRUST].join('\n');
    assert.equal(edited(text), `${text}\n[features]\nunified_exec_tty = false\n`);
    assert.equal(edited('model = "gpt-5"'), 'model = "gpt-5"\n\n[features]\nunified_exec_tty = false\n');
  });

  it('adds the key right under an existing [features] header, other keys kept', () => {
    const text = ['model = "m"', '[features]', 'web_search = true', TRUST].join('\n');
    assert.equal(edited(text), ['model = "m"', '[features]', 'unified_exec_tty = false', 'web_search = true', TRUST].join('\n'));
  });

  it('turns the key off where it is on, keeping its indent and how its key was written', () => {
    assert.equal(edited('[features]\n  unified_exec_tty = true # on\n'), '[features]\n  unified_exec_tty = false\n');
    assert.equal(edited('[ features ]\n"unified_exec_tty"=true\n'), '[ features ]\n"unified_exec_tty" = false\n');
    assert.equal(edited('features.unified_exec_tty = true\n[other]\n'), 'features.unified_exec_tty = false\n[other]\n');
  });

  it('changes nothing when the key is already off', () => {
    assert.deepEqual(off('[features]\nunified_exec_tty = false\n'), { ok: true, text: undefined });
    assert.deepEqual(off('[features]\nunified_exec_tty = false # teamrig\n'), { ok: true, text: undefined });
    assert.deepEqual(off('features . unified_exec_tty = false\n'), { ok: true, text: undefined });
  });

  it('adds a root dotted key beside the root dotted keys already into the table, never a second table', () => {
    assert.equal(edited('features.web_search = true\n[other]\nx = 1\n'), 'features.web_search = true\nfeatures.unified_exec_tty = false\n[other]\nx = 1\n');
  });

  it('reads no key or header inside a multi-line string, nor a same-named key of another table', () => {
    const text = ['notes = """', '[features]', 'unified_exec_tty = false', '"""', '[profiles.x.features]', 'unified_exec_tty = true', ''].join('\n');
    assert.equal(edited(text), `${text}\n[features]\nunified_exec_tty = false\n`);
    assert.equal(edited("a = '''one line'''\n"), "a = '''one line'''\n\n[features]\nunified_exec_tty = false\n");
  });

  it('keeps the file\'s CRLF line ends', () => {
    assert.equal(edited('model = "m"\r\n'), 'model = "m"\r\n\r\n[features]\r\nunified_exec_tty = false\r\n');
  });

  it('skips an array of tables, so its keys never read as the table\'s', () => {
    assert.equal(edited('[[profiles]]\nfeatures.unified_exec_tty = false\n'), '[[profiles]]\nfeatures.unified_exec_tty = false\n\n[features]\nunified_exec_tty = false\n');
  });

  it('refuses an inline table, which it cannot add a key to line by line', () => {
    const answer = off('features = { web_search = true }\n');
    assert.equal(answer.ok, false);
    assert.match(answer.ok ? '' : answer.problem, /inline table.*set features\.unified_exec_tty = false in it by hand/);
  });
});

function profilesOff(text: string): TomlEdit {
  return withBooleanKeyInEach(text, 'profiles', 'features.unified_exec_tty', false);
}

function profilesEdited(text: string): string {
  const answer = profilesOff(text);
  assert.ok(answer.ok, JSON.stringify(answer));
  assert.notEqual(answer.text, undefined, 'the text changes');
  return answer.text ?? '';
}

describe("Codex CLI's config.toml: a boolean key set in each named profile", () => {
  it('turns the key off in every profile that turns it on, however the key is written', () => {
    const text = [
      '[features]',
      'unified_exec_tty = false',
      '[profiles.fast.features]',
      'unified_exec_tty = true # mine',
      '[profiles."deep work"]',
      'model = "m"',
      '  features.unified_exec_tty = true',
      'profiles.root.features.unified_exec_tty = true',
      TRUST,
    ].join('\n');
    assert.equal(
      profilesEdited(text),
      [
        '[features]',
        'unified_exec_tty = false',
        '[profiles.fast.features]',
        'unified_exec_tty = false',
        '[profiles."deep work"]',
        'model = "m"',
        '  features.unified_exec_tty = false',
        'profiles.root.features.unified_exec_tty = false',
        TRUST,
      ].join('\n'),
    );
  });

  it('adds nothing and changes nothing when no profile turns the key on', () => {
    for (const text of ['', '[profiles.fast]\nmodel = "m"\n', '[profiles.fast.features]\nunified_exec_tty = false\n', '[features]\nunified_exec_tty = true\n']) {
      assert.deepEqual(profilesOff(text), { ok: true, text: undefined }, text);
    }
  });

  it("leaves another table's same-named key, a key inside a multi-line string and an array of tables as they are", () => {
    const text = ['[other.fast.features]', 'unified_exec_tty = true', 'note = """', '[profiles.x.features]', 'unified_exec_tty = true', '"""', '[[profiles]]', 'features.unified_exec_tty = true', ''].join('\n');
    assert.deepEqual(profilesOff(text), { ok: true, text: undefined });
  });

  it('keeps the CRLF line ends', () => {
    assert.equal(profilesEdited('[profiles.a.features]\r\nunified_exec_tty = true\r\n'), '[profiles.a.features]\r\nunified_exec_tty = false\r\n');
  });

  it('refuses an inline table under the profiles that may hold the key, and passes one that cannot', () => {
    for (const text of ['[profiles.a]\nfeatures = { unified_exec_tty = true }\n', 'profiles = { a = { features = { unified_exec_tty = true } } }\n']) {
      const answer = profilesOff(text);
      assert.equal(answer.ok, false, text);
      assert.match(answer.ok ? '' : answer.problem, /inline table that may hold unified_exec_tty/u);
    }
    assert.deepEqual(profilesOff('[profiles.a]\nmodel_providers = { x = 1 }\n'), { ok: true, text: undefined });
  });

  it('refuses an inline table under the profiles that spans lines, as its key may sit on a later line (T5362)', () => {
    for (const text of ['[profiles.a]\nfeatures = {\n  unified_exec_tty = true,\n}\n', 'profiles = {\n  a = { features = { unified_exec_tty = true } },\n}\n']) {
      const answer = profilesOff(text);
      assert.equal(answer.ok, false, text);
      assert.match(answer.ok ? '' : answer.problem, /inline table that may hold unified_exec_tty/u);
    }
  });
});

function whereSetOff(text: string): TomlEdit {
  return withBooleanKeyWhereSet(text, 'features', 'unified_exec_tty', false);
}

describe("a Codex profile file's boolean key, set only where it is already written", () => {
  it('turns the key off under its table or as a root dotted key, keeping its indent and every other line', () => {
    const cases: ReadonlyArray<readonly [string, string]> = [
      ['model = "m"\n[features]\n  unified_exec_tty = true # on\nweb_search = true\n', 'model = "m"\n[features]\n  unified_exec_tty = false\nweb_search = true\n'],
      ['features.unified_exec_tty = true\n[other]\n', 'features.unified_exec_tty = false\n[other]\n'],
      ['[features]\r\nunified_exec_tty = true\r\n', '[features]\r\nunified_exec_tty = false\r\n'],
    ];
    for (const [text, expected] of cases) {
      assert.deepEqual(whereSetOff(text), { ok: true, text: expected }, text);
    }
  });

  it('adds nothing where the key is not written, or already reads off, so the root setting stays the one in force', () => {
    for (const text of ['', 'model = "m"\n', '[features]\nweb_search = true\n', '[features]\nunified_exec_tty = false\n', 'features = { web_search = true }\n']) {
      assert.deepEqual(whereSetOff(text), { ok: true, text: undefined }, text);
    }
  });

  it('refuses an inline features table that may hold the key', () => {
    const answer = whereSetOff('features = { unified_exec_tty = true }\n');
    assert.equal(answer.ok, false);
    assert.match(answer.ok ? '' : answer.problem, /inline table that may hold unified_exec_tty.*set unified_exec_tty = false in it by hand/u);
  });

  it('refuses an inline features table that spans lines, as its key may sit on a later line (T5362)', () => {
    const answer = whereSetOff('features = {\n  unified_exec_tty = true,\n}\n');
    assert.equal(answer.ok, false);
    assert.match(answer.ok ? '' : answer.problem, /inline table that may hold unified_exec_tty/u);
  });

  it('reads an inline table as open past a nested close, a quoted brace, a commented one or an open string (T5362)', () => {
    for (const text of [
      'features = { a = { b = 1 },\n  unified_exec_tty = true,\n}\n',
      'features = { a = "}",\n  unified_exec_tty = true,\n}\n',
      "features = { a = '}',\n  unified_exec_tty = true,\n}\n",
      'features = { a = 1, # }\n  unified_exec_tty = true,\n}\n',
      'features = { a = "open,\n  unified_exec_tty = true,\n}\n',
    ]) {
      const answer = whereSetOff(text);
      assert.equal(answer.ok, false, text);
      assert.match(answer.ok ? '' : answer.problem, /inline table that may hold unified_exec_tty/u);
    }
  });

  it('passes an inline table closed on its line that does not name the key, nested or holding quoted braces (T5362)', () => {
    for (const text of ['features = { a = { b = 1 } }\n', 'features = { a = "{", b = \'{\' } # {\n', 'features = { a = "\\"{" }\n']) {
      assert.deepEqual(whereSetOff(text), { ok: true, text: undefined }, text);
    }
  });
});

describe('tomlString', () => {
  it('writes a literal string, so a Windows path reads as written', () => {
    assert.equal(tomlString('C:\\Kit\\teamrig\\teams'), "'C:\\Kit\\teamrig\\teams'");
    assert.equal(tomlString('/srv/ada/.teamrig/teams'), "'/srv/ada/.teamrig/teams'");
  });

  it('writes a basic string, escaped, for text holding a quote or a control character', () => {
    assert.equal(tomlString("it's"), '"it\'s"');
    assert.equal(tomlString('a"b\\c\''), '"a\\"b\\\\c\'"');
    assert.equal(tomlString("x'\n"), '"x\'\\u000a"');
  });
});

describe('rootString', () => {
  it("reads a root key's string, basic or literal, past a trailing comment", () => {
    assert.equal(rootString('default_permissions = "dev" # mine\n[x]\n', 'default_permissions'), 'dev');
    assert.equal(rootString("default_permissions = ':workspace'\n", 'default_permissions'), ':workspace');
    assert.equal(rootString('default_permissions = "a\\u0062"\n', 'default_permissions'), 'ab');
  });

  it('reads nothing for a key under a table, a key set to no string, or no key', () => {
    assert.equal(rootString('[x]\ndefault_permissions = "dev"\n', 'default_permissions'), undefined);
    assert.equal(rootString('default_permissions = 1\n', 'default_permissions'), undefined);
    assert.equal(rootString('default_permissions = """dev"""\n', 'default_permissions'), undefined);
    assert.equal(rootString('', 'default_permissions'), undefined);
  });
});

describe('holdsTable', () => {
  it('finds a table by its header, a sub-table, a dotted key or an inline table', () => {
    for (const text of ['[permissions.dev]\n', '[permissions.dev.filesystem]\n', 'permissions.dev.x = 1\n', '[permissions]\ndev = { x = 1 }\n', '[permissions."dev"]\n']) {
      assert.equal(holdsTable(text, ['permissions', 'dev']), true, text);
    }
  });

  it('finds no table that only starts with the same letters, or none at all', () => {
    assert.equal(holdsTable('[permissions.devx]\n', ['permissions', 'dev']), false);
    assert.equal(holdsTable('', ['permissions', 'dev']), false);
  });
});

const ROOTS = { table: 'sandbox_workspace_write', key: 'writable_roots' } as const;
const TEAMS = '/k/teams';

function rooted(text: string, add = true, same?: (left: string, right: string) => boolean): TomlEdit {
  return withStringInArray(text, ROOTS.table, ROOTS.key, TEAMS, same === undefined ? { add } : { add, same });
}

describe('withStringInArray', () => {
  it('adds the key as a one-item list in a new table, or under its header, when the file has none', () => {
    assert.deepEqual(rooted(''), { ok: true, text: "[sandbox_workspace_write]\nwritable_roots = ['/k/teams']\n" });
    assert.deepEqual(rooted('model = "m"\n'), { ok: true, text: "model = \"m\"\n\n[sandbox_workspace_write]\nwritable_roots = ['/k/teams']\n" });
    assert.deepEqual(rooted('[sandbox_workspace_write]\nnetwork_access = true\n'), { ok: true, text: "[sandbox_workspace_write]\nwritable_roots = ['/k/teams']\nnetwork_access = true\n" });
  });

  it('adds nothing where the key is missing and add is off', () => {
    assert.deepEqual(rooted('model = "m"\n', false), { ok: true, text: undefined });
  });

  it('puts the entry at the end of a one-line list, empty or not, other items kept', () => {
    assert.deepEqual(rooted('[sandbox_workspace_write]\nwritable_roots = ["/a"] # mine\n'), { ok: true, text: "[sandbox_workspace_write]\nwritable_roots = [\"/a\", '/k/teams'] # mine\n" });
    assert.deepEqual(rooted('[sandbox_workspace_write]\nwritable_roots = []\n'), { ok: true, text: "[sandbox_workspace_write]\nwritable_roots = ['/k/teams']\n" });
    assert.deepEqual(rooted('sandbox_workspace_write.writable_roots = ["/a"]\n'), { ok: true, text: "sandbox_workspace_write.writable_roots = [\"/a\", '/k/teams']\n" });
  });

  it('puts the entry before the close of a list that spans lines, after a trailing comma or a comment', () => {
    assert.deepEqual(rooted('[sandbox_workspace_write]\nwritable_roots = [\n  "/a",\n]\n'), { ok: true, text: "[sandbox_workspace_write]\nwritable_roots = [\n  \"/a\",\n'/k/teams']\n" });
    assert.deepEqual(rooted('[sandbox_workspace_write]\nwritable_roots = [\n  "/a" # mine ]\n]\n'), { ok: true, text: "[sandbox_workspace_write]\nwritable_roots = [\n  \"/a\" # mine ]\n, '/k/teams']\n" });
  });

  it('keeps CRLF line ends', () => {
    assert.deepEqual(rooted('[sandbox_workspace_write]\r\nwritable_roots = ["/a"]\r\n'), { ok: true, text: "[sandbox_workspace_write]\r\nwritable_roots = [\"/a\", '/k/teams']\r\n" });
  });

  it('changes nothing when an item already names the entry, as written, escaped or as `same` reads it', () => {
    assert.deepEqual(rooted("[sandbox_workspace_write]\nwritable_roots = ['/a', '/k/teams']\n"), { ok: true, text: undefined });
    assert.deepEqual(rooted('[sandbox_workspace_write]\nwritable_roots = ["\\u002Fk/teams"]\n'), { ok: true, text: undefined });
    const caseBlind = (left: string, right: string): boolean => left.toLowerCase() === right.toLowerCase();
    assert.deepEqual(rooted('[sandbox_workspace_write]\nwritable_roots = ["/K/Teams"]\n', true, caseBlind), { ok: true, text: undefined });
  });

  it('refuses a list holding anything but one-line strings, or a key set to no list', () => {
    for (const text of ['writable_roots = [1]', 'writable_roots = [["/a"]]', 'writable_roots = ["""/a"""]', 'writable_roots = ["/a" "/b"]', 'writable_roots = [,]', 'writable_roots = "/a"', 'writable_roots = ["/a"']) {
      const answer = rooted(`[sandbox_workspace_write]\n${text}\n`);
      assert.equal(answer.ok, false, text);
      assert.match(answer.ok ? '' : answer.problem, /something other than a list of strings.*add it by hand/u);
    }
  });

  it('refuses to add the key to a table set inline', () => {
    const answer = rooted('sandbox_workspace_write = { network_access = true }\n');
    assert.match(answer.ok ? '' : answer.problem, /inline table/u);
  });
});

const FILESYSTEM = ['permissions', 'dev', 'filesystem'] as const;

function granted(text: string, parts: readonly string[] = FILESYSTEM, key = TEAMS): TomlEdit {
  return withStringKey(text, parts, key, 'write');
}

describe('withStringKey', () => {
  it('adds a path key, quoted, under the table header, other keys kept', () => {
    assert.deepEqual(granted('[permissions.dev.filesystem]\n":minimal" = "read"\n'), { ok: true, text: "[permissions.dev.filesystem]\n'/k/teams' = 'write'\n\":minimal\" = \"read\"\n" });
  });

  it('adds a new table at the end, writing a word that cannot be bare quoted, and finds it on a second run', () => {
    const first = granted('model = "m"\n', ['permissions', 'my dev', 'filesystem']);
    assert.deepEqual(first, { ok: true, text: "model = \"m\"\n\n[permissions.'my dev'.filesystem]\n'/k/teams' = 'write'\n" });
    assert.deepEqual(granted(first.ok ? (first.text ?? '') : '', ['permissions', 'my dev', 'filesystem']), { ok: true, text: undefined });
  });

  it('changes nothing when the key already reads so, its key written basic and escaped', () => {
    assert.deepEqual(granted("[permissions.dev.filesystem]\n'/k/teams' = 'write'\n"), { ok: true, text: undefined });
    assert.deepEqual(granted('[permissions.dev.filesystem]\n"C:\\\\k\\\\teams" = "write"\n', FILESYSTEM, 'C:\\k\\teams'), { ok: true, text: undefined });
  });

  it('sets a string that reads otherwise, keeping its indent and key as written', () => {
    assert.deepEqual(granted("[permissions.dev.filesystem]\n  '/k/teams' = 'read'\n"), { ok: true, text: "[permissions.dev.filesystem]\n  '/k/teams' = 'write'\n" });
  });

  it('refuses a key set to no string, a table set inline, or one set by dotted keys of a table above', () => {
    const notString = granted("[permissions.dev.filesystem]\n'/k/teams' = { x = 1 }\n");
    assert.match(notString.ok ? '' : notString.problem, /something other than a string.*by hand/u);
    const inline = granted('[permissions.dev]\nfilesystem = { ":minimal" = "read" }\n');
    assert.match(inline.ok ? '' : inline.problem, /inline table/u);
    const dotted = granted('[permissions.dev]\nfilesystem.":minimal" = "read"\n');
    assert.match(dotted.ok ? '' : dotted.problem, /dotted keys under \[permissions\.dev\].*by hand/u);
  });
});
