import { isActId } from "./record.js";
/** The record for the act a proof was spent on, its challenge and the signature bytes an adapter answered. */
export function ownerProofRecord(actId, challenge, signature) {
    if (!isActId(actId)) {
        throw new Error(`an act id is a lowercase UUID, not "${actId}"`);
    }
    return { actId, challenge, signature: signature.toString('base64') };
}
/** The signature bytes a record holds. */
export function recordSignature(record) {
    return Buffer.from(record.signature, 'base64');
}
