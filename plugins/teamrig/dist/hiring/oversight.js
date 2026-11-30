/**
 * The two oversight roles every team needs a holder for (T5477): a security reviewer and a delivery owner. `hire --role`
 * takes the word a person types for one, and fills the hire's job from the brief here, so a lead adding the missing role
 * writes no job text of its own; `check` names the same word in its ROLE-MISSING fix.
 */
export const OVERSIGHT_WORDS = ['security', 'delivery'];
export const OVERSIGHT_ROLES = {
    security: {
        role: 'securityReviewer',
        title: 'security reviewer',
        brief: 'Security reviewer (roles.securityReviewer): reviews the privileged commands sessions ask to run (exec), audits each hand step file before the human runs it, and takes the secret and security findings; its asks come first and it never holds anyone for budget',
    },
    delivery: {
        role: 'deliveryOwner',
        title: 'delivery owner',
        brief: 'Delivery owner (roles.deliveryOwner): owns the delivery flow (the queue, merges, deploys and their proofs) and fleet health (sessions, room on the host, restores, alerts)',
    },
};
export function isOversightWord(text) {
    return OVERSIGHT_WORDS.some((word) => word === text);
}
/** The word `hire --role` takes for a role. */
export function oversightWordOf(role) {
    return role === 'securityReviewer' ? 'security' : 'delivery';
}
