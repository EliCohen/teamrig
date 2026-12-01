/**
 * The shape of a rule on the keep-list: a tool, or a tool and a command with at most a trailing ` *` or `:*`. No other
 * `*`, no path or URL (`/`, `\`), no parenthesis and no line break, so a kept rule approves one command and its
 * arguments, never a program's every use or a file.
 */
export const KEEP_RULE_PATTERN = /^[A-Za-z][\w-]*(?:\([^*/\\()\r\n]+(?: \*|:\*)?\))?$/;
/** Holds a value one of the secret shapes matches. The rule is read as the keep-list reads it, so a prefix rule ending in `secret:*` is not taken for a `secret:` assignment. */
export function holdsCredential(grammar, rule, secrets) {
    return secrets.find(grammar.normal(rule)) !== undefined;
}
/**
 * The class a rule is counted under: its tool class (`HostAllowGrammar.toolClass`), and `credential`, `wide` or
 * `exact`. A credential comes first: it is a reason to remove the rule whatever the rule approves.
 */
export function ruleClass(grammar, rule, secrets) {
    const kind = holdsCredential(grammar, rule, secrets) ? 'credential' : grammar.wide(rule) ? 'wide' : 'exact';
    return `${grammar.toolClass(rule)} ${kind}`;
}
/** The team's `permissions.keepAllow` list, read in the host's grammar: a rule on it stays, and so does one a kept wider rule covers. */
export class KeepList {
    grammar;
    kept;
    constructor(grammar, rules) {
        this.grammar = grammar;
        this.kept = new Set(rules.map((rule) => grammar.normal(rule)));
    }
    keeps(rule) {
        const normal = this.grammar.normal(rule);
        return this.kept.has(normal) || this.grammar.covering(normal).some((wider) => this.kept.has(wider));
    }
}
function countByClass(grammar, rules, secrets) {
    return mergeCounts([rules.map((rule) => [ruleClass(grammar, rule, secrets), 1])]);
}
/** Several class counts added up, largest first, then by name. */
export function mergeCounts(all) {
    const counts = new Map();
    for (const [name, count] of all.flat()) {
        counts.set(name, (counts.get(name) ?? 0) + count);
    }
    return [...counts].sort(([leftName, left], [rightName, right]) => right - left || leftName.localeCompare(rightName));
}
/** The total of class counts. */
export function countOf(counts) {
    return counts.reduce((total, [, count]) => total + count, 0);
}
/** Splits an allow list into what a trim keeps and what it removes; a rule on the keep-list always stays. */
export function planAllowTrim(allow, keep, mode, secrets) {
    const { grammar } = keep;
    const removes = (rule) => !keep.keeps(rule) && (mode === 'all' || grammar.wide(rule) || holdsCredential(grammar, rule, secrets));
    const after = allow.filter((rule) => !removes(rule));
    const listed = after.filter((rule) => keep.keeps(rule));
    return {
        after,
        listed,
        keptOther: countByClass(grammar, after.filter((rule) => !keep.keeps(rule)), secrets),
        removed: countByClass(grammar, allow.filter(removes), secrets),
    };
}
/** Class counts as text, such as `Bash wide 17, WebFetch exact 50`. */
export function formatCounts(counts) {
    return counts.map(([name, count]) => `${name} ${count}`).join(', ');
}
