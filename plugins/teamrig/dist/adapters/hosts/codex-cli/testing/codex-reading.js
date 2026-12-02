/**
 * How Codex CLI 0.170.0 reads a command hook's stdout, written out by hand from its source
 * (`codex-rs/hooks/src/engine/output_parser.rs` and the output schemas beside it, tag rust-v0.170.0), so the specs
 * can ask what Codex would do with a reply the adapter prints.
 *
 * Codex refuses every unknown key, at the top and inside `hookSpecificOutput`, and every value of the wrong type. A
 * reply it refuses is no reply: on PreToolUse the call then runs. It also takes a reply it can read and still throws
 * the verdict away when the reply asks for something Codex has no hook for there (`ask`, an `allow` with no rewrite,
 * `continue: false` on a tool call); `invalid` says which.
 *
 * No Codex runs here: a spec that passes shows the adapter agrees with that source, not with a running Codex. It is
 * stricter than Codex in one way: a `null` is refused everywhere.
 */
function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
const UNIVERSAL = { continue: 'boolean', stopReason: 'string', suppressOutput: 'boolean', systemMessage: 'string' };
const BLOCK = { decision: ['block'], reason: 'string' };
const CONTEXT = { additionalContext: 'string' };
const APPROVAL = {
    required: { behavior: ['allow', 'deny'] },
    optional: { interrupt: 'boolean', message: 'string', updatedInput: 'any value', updatedPermissions: 'any value' },
};
const PRE_TOOL_VERDICT = {
    permissionDecision: ['allow', 'deny', 'ask'],
    permissionDecisionReason: 'string',
    updatedInput: 'any value',
};
function output(fields) {
    return { required: {}, optional: { ...UNIVERSAL, ...fields } };
}
function specific(event, fields) {
    return { required: { hookEventName: [event] }, optional: fields };
}
/** SessionEnd has no output schema: Codex never reads that hook's stdout. */
const OUTPUTS = {
    SessionStart: output({ hookSpecificOutput: specific('SessionStart', CONTEXT) }),
    SubagentStart: output({ hookSpecificOutput: specific('SubagentStart', CONTEXT) }),
    UserPromptSubmit: output({ ...BLOCK, hookSpecificOutput: specific('UserPromptSubmit', CONTEXT) }),
    PreToolUse: output({
        decision: ['approve', 'block'],
        reason: 'string',
        hookSpecificOutput: specific('PreToolUse', { ...CONTEXT, ...PRE_TOOL_VERDICT }),
    }),
    PermissionRequest: output({ hookSpecificOutput: specific('PermissionRequest', { decision: APPROVAL }) }),
    PostToolUse: output({ ...BLOCK, hookSpecificOutput: specific('PostToolUse', { ...CONTEXT, updatedMCPToolOutput: 'any value' }) }),
    PreCompact: output({}),
    PostCompact: output({}),
    SubagentStop: output(BLOCK),
    Stop: output(BLOCK),
};
function fits(value, kind) {
    if (kind === 'any value') {
        return value !== undefined && value !== null;
    }
    if (kind === 'boolean' || kind === 'string') {
        return typeof value === kind;
    }
    if (!('required' in kind)) {
        return typeof value === 'string' && kind.includes(value);
    }
    return (isRecord(value) &&
        Object.keys(value).every((key) => Object.hasOwn(kind.required, key) || Object.hasOwn(kind.optional, key)) &&
        Object.entries(kind.required).every(([key, inner]) => fits(value[key], inner)) &&
        Object.entries(kind.optional).every(([key, inner]) => !Object.hasOwn(value, key) || fits(value[key], inner)));
}
function partIn(record, key) {
    const value = record?.[key];
    return isRecord(value) ? value : undefined;
}
function textIn(record, key) {
    const value = record?.[key];
    return typeof value === 'string' ? value : undefined;
}
/** A reason as Codex uses one: trimmed, and no reason at all when blank. */
function reasonIn(record, key) {
    const reason = textIn(record, key)?.trim();
    return reason === undefined || reason === '' ? undefined : reason;
}
function toolCallInvalid(event, out) {
    if (out['continue'] === false) {
        return `${event} hook returned unsupported continue:false`;
    }
    if (out['stopReason'] !== undefined) {
        return `${event} hook returned unsupported stopReason`;
    }
    return out['suppressOutput'] === true ? `${event} hook returned unsupported suppressOutput` : undefined;
}
function preToolSpecificInvalid(verdict, part) {
    if (part['updatedInput'] !== undefined && verdict !== 'allow') {
        return 'PreToolUse hook returned updatedInput without permissionDecision:allow';
    }
    switch (verdict) {
        case 'allow':
            return part['updatedInput'] === undefined ? 'PreToolUse hook returned unsupported permissionDecision:allow' : undefined;
        case 'ask':
            return 'PreToolUse hook returned unsupported permissionDecision:ask';
        case 'deny':
            return reasonIn(part, 'permissionDecisionReason') === undefined ? 'PreToolUse hook returned permissionDecision:deny without a reason' : undefined;
        default:
            return part['permissionDecisionReason'] === undefined ? undefined : 'PreToolUse hook returned permissionDecisionReason without permissionDecision';
    }
}
function preToolLegacyInvalid(out) {
    switch (out['decision']) {
        case 'approve':
            return 'PreToolUse hook returned unsupported decision:approve';
        case 'block':
            return reasonIn(out, 'reason') === undefined ? 'PreToolUse hook returned decision:block without a non-empty reason' : undefined;
        default:
            return out['reason'] === undefined ? undefined : 'PreToolUse hook returned reason without decision';
    }
}
function preToolUseReads(out, part) {
    const verdict = part?.['permissionDecision'];
    const usesSpecific = part !== undefined && (verdict !== undefined || part['permissionDecisionReason'] !== undefined || part['updatedInput'] !== undefined);
    const invalid = toolCallInvalid('PreToolUse', out) ?? (usesSpecific ? preToolSpecificInvalid(verdict, part) : preToolLegacyInvalid(out));
    if (invalid !== undefined) {
        return { invalid };
    }
    if (!usesSpecific) {
        return { refused: out['decision'] === 'block' ? reasonIn(out, 'reason') : undefined };
    }
    return verdict === 'deny' ? { refused: reasonIn(part, 'permissionDecisionReason') } : { rewrite: part['updatedInput'] };
}
function permissionRequestReads(out, part) {
    const decision = partIn(part, 'decision');
    const universal = toolCallInvalid('PermissionRequest', out);
    if (universal !== undefined) {
        return { invalid: universal };
    }
    if (decision === undefined) {
        return {};
    }
    if (decision['updatedInput'] !== undefined || decision['updatedPermissions'] !== undefined || decision['interrupt'] === true) {
        return { invalid: 'PermissionRequest hook returned an unsupported updatedInput, updatedPermissions or interrupt:true' };
    }
    return decision['behavior'] === 'allow' ? { allowed: true } : { refused: reasonIn(decision, 'message') ?? 'PermissionRequest hook denied approval' };
}
function blockReads(event, out) {
    if (out['decision'] !== 'block') {
        return {};
    }
    const reason = reasonIn(out, 'reason');
    return reason === undefined ? { invalid: `${event} hook returned decision:block without a non-empty reason` } : { refused: reason };
}
function postToolUseReads(out, part) {
    if (out['suppressOutput'] === true) {
        return { invalid: 'PostToolUse hook returned unsupported suppressOutput' };
    }
    if (part?.['updatedMCPToolOutput'] !== undefined) {
        return { invalid: 'PostToolUse hook returned unsupported updatedMCPToolOutput' };
    }
    if (out['decision'] !== 'block' && out['continue'] !== false && out['reason'] !== undefined) {
        return { invalid: 'PostToolUse hook returned reason without decision' };
    }
    return blockReads('PostToolUse', out);
}
const VERDICTS = {
    PreToolUse: preToolUseReads,
    PermissionRequest: permissionRequestReads,
    PostToolUse: postToolUseReads,
    UserPromptSubmit: (out) => blockReads('UserPromptSubmit', out),
    SubagentStop: (out) => blockReads('SubagentStop', out),
    Stop: (out) => blockReads('Stop', out),
};
const NO_REPLY = {
    taken: false,
    invalid: undefined,
    refused: undefined,
    allowed: false,
    rewrite: undefined,
    stopped: false,
    context: undefined,
};
/** What Codex 0.170.0 does with a hook's stdout for `event`. */
export function codexReads(event, stdout) {
    const shape = OUTPUTS[event];
    if (shape === undefined || stdout.trim() === '') {
        return NO_REPLY;
    }
    let out;
    try {
        out = JSON.parse(stdout.trim());
    }
    catch {
        return NO_REPLY;
    }
    if (!isRecord(out) || !fits(out, shape)) {
        return NO_REPLY;
    }
    const part = partIn(out, 'hookSpecificOutput');
    const verdict = VERDICTS[event]?.(out, part) ?? {};
    return { ...NO_REPLY, taken: true, stopped: out['continue'] === false, context: textIn(part, 'additionalContext'), ...verdict };
}
