import { isDefaultModel } from "../config/launch.js";
/**
 * What a launch asks of the host's session launcher: the session's settings and restriction with what this start adds
 * to them. The `default` model is teamrig's own config word for "the host's", which no host knows, so it names no
 * model here and the host keeps its own; the launcher spells every flag.
 */
export function sessionStartOf(settings, restriction, rest) {
    const { model, effort } = settings;
    const { sandbox, approval, network } = restriction;
    return { ...rest, model: isDefaultModel(model) ? undefined : model, effort, sandbox, approval, network };
}
/**
 * The parts of `restriction` a host whose launcher passes `passes` cannot pass, in words (`sandbox read-only`), empty
 * when it passes them all. A start with one left is refused: run on the host's own config, the session could run
 * looser than its team asked (T6012). The network is one only a workspace-write sandbox has, so a network set under
 * any other sandbox, or none, is pinned by nothing and left too (security verdict T6085 F4).
 */
export function unpassedRestriction(restriction, passes) {
    const { sandbox, approval, network } = restriction;
    return [
        ...(sandbox === undefined || passes?.sandboxes.includes(sandbox) === true ? [] : [`sandbox ${sandbox}`]),
        ...(approval === undefined || passes?.approvals.includes(approval) === true ? [] : [`approval ${approval}`]),
        ...(network === undefined ? [] : unpassedNetwork(network, sandbox, passes)),
    ];
}
/** A set network in words when the start cannot pass it: the launcher pins none, or the sandbox is not workspace-write. */
function unpassedNetwork(network, sandbox, passes) {
    const words = `network ${network ? 'on' : 'off'}`;
    if (passes?.network !== true)
        return [words];
    return sandbox === 'workspace-write' ? [] : [`${words} without sandbox workspace-write`];
}
/**
 * The first of a config load's issues that sits in `open.restriction`, or in the `open` section it hangs on: a part
 * that fails its check loads on its default, no restriction, so a start must refuse while one is there, never run
 * looser than the team asked for a typo (security verdict T6085 F2). An issue elsewhere in the config leaves it whole.
 */
export function restrictionIssueOf(issues) {
    return issues.find(({ path }) => path === 'open' || path === 'open.restriction' || path.startsWith('open.restriction.'));
}
/**
 * The first of the host's project config files for `project` that loosens a start under `restriction` past what the
 * launcher pins, read with `read` (undefined for a file that is not there); undefined when the restriction sets
 * nothing, the host reads no such file, or none loosens it. A session's workspace holds these files, so a session
 * could plant one for the next restricted start there (T6012, security verdict T6079 E4).
 */
export async function looseningFileOf(restriction, loosening, where, read) {
    const { sandbox, approval, network } = restriction;
    if (loosening === undefined || (sandbox === undefined && approval === undefined && network === undefined))
        return undefined;
    for (const file of loosening.files(where.project, where.userHome)) {
        const text = await read(file);
        const problem = text === undefined ? undefined : loosening.problem(file, text, { sandbox, approval, network });
        if (problem !== undefined)
            return { file, problem };
    }
    return undefined;
}
