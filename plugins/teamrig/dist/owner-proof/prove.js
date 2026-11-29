import { randomUUID } from 'node:crypto';
import { challengeCode, challengeHex } from "./challenge.js";
import { PROOF_DOMAIN } from "./challenge-shape.js";
import { ownerProofRecord } from "./record-bytes.js";
import { actDigest, verifyProof } from "./verify.js";
/** The pinned key a proof signs with: the one named, else the only pin; several pins and none named is refused. */
export function signingKey(pins, keyId) {
    if (keyId !== undefined) {
        return pins.some((pin) => pin.keyId === keyId) ? keyId : { kind: 'key-unknown', keyId };
    }
    const [only, ...rest] = pins;
    if (only !== undefined && rest.length === 0)
        return only.keyId;
    return { kind: 'key-ambiguous', keyIds: pins.map((pin) => pin.keyId) };
}
function refused(refusal) {
    return { kind: 'refused', refusal };
}
/**
 * Asks the owner's key to sign one owner-only act now and checks the signature at once (T4758 C1 design pick 3): a
 * nonce is issued for the act, the adapter signs the challenge's digest after the owner's gesture, and the nonce is
 * spent by a fresh act id before the signature is verified, so it is one use whatever the check says. A nonce whose
 * signing was declined stays unused and expires. The binding comes from what teamrig is about to run, never from the
 * proof.
 */
export async function proveAct(deps, request) {
    const { state, adapter, ledger, clock } = deps;
    if (state.kind === 'off')
        return { kind: 'off' };
    if (state.kind === 'turned-down')
        return refused({ kind: 'turned-down', why: state.why });
    if (adapter.id !== state.adapter)
        return refused({ kind: 'adapter-changed', configured: state.adapter, running: adapter.id });
    const keyId = signingKey(state.pins, request.keyId);
    if (typeof keyId !== 'string')
        return refused(keyId);
    const { binding } = request;
    const issuedAt = clock.now();
    const expires = issuedAt + deps.ttlSeconds * 1000;
    const nonce = await ledger.issue(actDigest(binding), expires);
    const challenge = {
        domain: PROOF_DOMAIN,
        keyId,
        hostId: binding.hostId,
        team: binding.team,
        act: binding.act,
        commit: binding.commit,
        cardDigest: binding.cardDigest,
        nonce,
        issuedAt: new Date(issuedAt).toISOString(),
        expires: new Date(expires).toISOString(),
    };
    deps.show({ act: binding.act, commit: binding.commit, code: challengeCode(challenge) });
    const signed = await adapter.sign(keyId, challengeHex(challenge));
    if (signed.kind === 'declined')
        return refused({ kind: 'declined' });
    if (signed.kind === 'unavailable')
        return refused({ kind: 'unavailable', why: signed.why });
    const actId = (deps.newActId ?? randomUUID)();
    const nonceState = await ledger.take(nonce, actId);
    const verdict = verifyProof({ challenge, signature: signed.signature, pins: state.pins, expected: binding, nonce: nonceState, now: clock.now() });
    if (!verdict.ok)
        return refused({ kind: 'not-verified', reason: verdict.reason });
    return { kind: 'proved', record: ownerProofRecord(actId, challenge, signed.signature) };
}
