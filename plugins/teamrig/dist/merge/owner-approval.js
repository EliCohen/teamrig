import { recordSignature } from "../owner-proof/record-bytes.js";
import { verifyRecordedProof } from "../owner-proof/verify.js";
import { ownerDecideAct } from "../register/policy.js";
import { landedRun, workChanges } from "./work-commits.js";
const TURNED_DOWN = {
    'no-pins': 'owner.proof.pins holds no key now',
    'adapter-none': 'owner.proof.adapter is none now',
    'adapter-unavailable': "owner.proof.adapter's key cannot sign on this system now",
};
const refused = (reason) => ({ kind: 'refused', reason });
/**
 * Why the approved commit's work does not carry to `head`, rebased onto `base`; undefined when it does (T5900): the
 * same work commits, patch for patch and in order (workChanges), after the leading run a parent branch that landed
 * first carries under main's shas (landedRun). An equal sha carries at once; a range git cannot read, or an approved
 * commit with no work of its own, never does.
 */
function carryRefusal(ports, approved, base, head) {
    if (approved === head)
        return undefined;
    const approvedWork = ports.workCommits(base, approved);
    const mainWork = ports.workCommits(approved, base);
    const headWork = ports.workCommits(base, head);
    if (approvedWork === undefined || mainWork === undefined || headWork === undefined) {
        return `git could not read the work of the approved ${approved.slice(0, 9)} or of ${head.slice(0, 9)} over ${base.slice(0, 9)}`;
    }
    const own = approvedWork.slice(landedRun(approvedWork, mainWork).length);
    if (own.length === 0)
        return `the approved ${approved.slice(0, 9)} carries no work of its own over ${base.slice(0, 9)}`;
    const changes = workChanges(own, headWork);
    return changes.length === 0 ? undefined : `${head.slice(0, 9)} is not the approved ${approved.slice(0, 9)} rebased (${changes.join('; ')})`;
}
/**
 * Whether the owner's approval of a task holds for the merge about to land `base..head` (T5900, T4758 C1 a). Only
 * while the proof is not off, and only for a task that ever waited on the owner's approval: it is refused while it
 * still waits on it, while the proof is turned down, and unless the latest Decided that gave an approval cleared the
 * owner's, as the owner's own signed approve of a commit whose work `head` carries. Then the recorded proof is checked
 * again (verifyRecordedProof) against the act rebuilt from the register and this host, never from the event.
 */
export async function ownerApprovalVerdict(setup, ports, task, base, head) {
    const { team, owner, state } = setup;
    if (state.kind === 'off')
        return { kind: 'clear' };
    const label = `${task.id} waited on approval:${owner}`;
    if (task.waits.some((reason) => reason.kind === 'approval' && reason.who === owner))
        return refused(`${task.id} still waits on approval:${owner}`);
    if (!task.approvals.asked.includes(owner))
        return { kind: 'clear' };
    if (state.kind === 'turned-down')
        return refused(`${label} and the owner proof is turned down: ${TURNED_DOWN[state.why]}`);
    const { decided } = task.approvals;
    if (decided === null || !decided.cleared.includes(owner))
        return refused(`${label}, but no Decided cleared it`);
    const { ownerProof, answer } = decided;
    if (ownerProof === undefined)
        return refused(`${label}, but the Decided that cleared it holds no owner proof`);
    if (answer?.kind !== 'approve')
        return refused(`${label}, but the Decided that cleared it holds no owner approve`);
    const { challenge } = ownerProof;
    if (challenge.commit === null)
        return refused(`${label}, but the owner's proof names no commit`);
    const carry = carryRefusal(ports, challenge.commit, base, head);
    if (carry !== undefined)
        return refused(`${label}: ${carry}; the new work needs the owner's approval again`);
    const expected = { team, hostId: await ports.hostId(), act: ownerDecideAct(team, task.id, answer), commit: challenge.commit, cardDigest: challenge.cardDigest };
    const verdict = verifyRecordedProof({
        challenge,
        signature: recordSignature(ownerProof),
        pins: state.pins,
        expected,
        nonce: await ports.nonceOf(challenge.nonce),
        actId: ownerProof.actId,
    });
    return verdict.ok ? { kind: 'proved', keyId: verdict.keyId } : refused(`${label}, but the owner's proof does not hold (${verdict.reason})`);
}
