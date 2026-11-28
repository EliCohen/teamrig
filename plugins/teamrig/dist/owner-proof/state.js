/**
 * The state comes from whether a key was ever enrolled, never from `adapter` alone: the parser turns a bad adapter
 * into `none` and drops a bad pin, so one bad config write must turn the proof down, not off (T4758 security read, O3).
 */
export function proofState(input) {
    const { proof, adapterAvailable, enrolmentRecorded } = input;
    const enrolled = proof.pins.length > 0 || enrolmentRecorded;
    if (!enrolled)
        return { kind: 'off' };
    if (proof.pins.length === 0)
        return { kind: 'turned-down', why: 'no-pins' };
    if (proof.adapter === 'none')
        return { kind: 'turned-down', why: 'adapter-none' };
    if (!adapterAvailable)
        return { kind: 'turned-down', why: 'adapter-unavailable' };
    return { kind: 'on', adapter: proof.adapter, pins: proof.pins };
}
