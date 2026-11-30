import { ANCESTOR_ROLES, roleHolderOf } from "../config/roster.js";
import { describeTreeProblem } from "../config/tree.js";
import { formatAddress } from "../core/address.js";
import { KIT_NAME } from "../core/home.js";
import { OVERSIGHT_ROLES, oversightWordOf } from "../hiring/oversight.js";
/** The session holding `role` on the team above `team`, as a child team may name it (`<team>/<id>`); undefined when none does. */
function parentHolderOf(tree, team, role) {
    const parent = tree.parentOf(team);
    const parentNode = parent === undefined ? undefined : tree.node(parent);
    if (parent === undefined || parentNode === undefined) {
        return undefined;
    }
    const holder = roleHolderOf(parentNode.roles, role, parent);
    // Only a session that holds the role on its own team is a holder a child may name (the tree's tree-role check).
    return holder !== undefined && tree.node(holder.team)?.roles[role] === holder.id ? holder : undefined;
}
/** The text of a ROLE-MISSING warning: which role the team lacks, why it needs one, and the fixes. */
export function roleMissingText(team, role, parentHolder) {
    const { title } = OVERSIGHT_ROLES[oversightWordOf(role)];
    const hire = `${KIT_NAME} hire <id> --role ${oversightWordOf(role)} --yes`;
    const own = `${KIT_NAME} config set roles.${role} <id> --yes`;
    const fixes = parentHolder === undefined
        ? `hire one (${hire}) or name a session of the team (${own})`
        : `name the parent's (${KIT_NAME} config set roles.${role} ${formatAddress(parentHolder)} --yes), hire one (${hire}) or name a session of the team (${own})`;
    return `ROLE-MISSING team ${team} has no ${title} (roles.${role}), so no session takes that oversight: ${fixes}`;
}
/**
 * ROLE-MISSING and ROLE-UNREACHABLE (T5477), for `check`: every team needs a security reviewer and a delivery owner,
 * its own or one on a team above it. A role no one holds leaves privileged commands, hand steps or the delivery flow
 * with no reviewer, and the team config is no one session's but the lead's, so each warning goes to the lead. A role
 * left to a team above counts only while that team is in the tree and the session named holds the role there: the
 * tree's own `tree-role` problems say when it does not. Each key names the team and the role, so the lead is told
 * once while it stands.
 */
export function oversightRoleWarnings(tree, team) {
    const node = tree.node(team);
    if (node === undefined) {
        return [];
    }
    const source = `the oversight role check of team ${team} (roles)`;
    const unreachable = tree.problemsOf(team).flatMap((problem) => problem.kind === 'tree-role' && problem.team === team
        ? [{ key: `role-unreachable ${team} ${problem.role}`, source, text: `ROLE-UNREACHABLE ${describeTreeProblem(problem, KIT_NAME)}` }]
        : []);
    const missing = ANCESTOR_ROLES.flatMap((role) => roleHolderOf(node.roles, role, team) === undefined
        ? [{ key: `role-missing ${team} ${role}`, source, text: roleMissingText(team, role, parentHolderOf(tree, team, role)) }]
        : []);
    return [...missing, ...unreachable];
}
