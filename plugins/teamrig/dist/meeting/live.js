import { KIT_NAME } from "../core/home.js";
import { meetingsOnOf } from "./schedule.js";
import { phaseOf } from "./state.js";
/** Every meeting live now in `teams`, team by team, the daily one before the booked ones. */
export function liveMeetingsOf(teams, now) {
    return teams.flatMap(({ team, booked, daily }) => [
        ...(phaseOf(daily, now).kind === 'open' ? [{ kind: 'daily', team }] : []),
        ...meetingsOnOf(booked, now).map((meeting) => ({ kind: 'booked', team, meeting })),
    ]);
}
/** A live meeting as `team`'s caller reads it: `M3 (the pane)`, `web/M3 (the pane)` on another team, or the daily one's team. */
export function liveNameOf(live, team) {
    if (live.kind === 'daily') {
        return `the daily meeting of team ${live.team}`;
    }
    const about = live.meeting.about.trim().replace(/[.\s]+$/, '');
    return `${live.team === team ? '' : `${live.team}/`}${live.meeting.id} (${about})`;
}
/**
 * Who ends a live meeting a switch cannot, as `team`'s caller reads it: a daily meeting its team's lead, another
 * team's booked one that team, one of `team` the lead or the session met.
 */
export function liveEndOf(live, team) {
    if (live.kind === 'daily') {
        return `team ${live.team}'s lead ends it: ${KIT_NAME} meeting end`;
    }
    const who = live.team === team ? `the lead or ${live.meeting.session}` : `team ${live.team}`;
    return `${who} ends it: ${KIT_NAME} meeting end ${live.meeting.id}`;
}
/**
 * The refusal of a start over `live`, read by `team`'s caller. `switchable` says which live meetings a switch ends:
 * those it cannot are named with their own end command instead of the switch.
 */
export function liveRefusal(live, team, ways, switchable) {
    const names = live.map((each) => liveNameOf(each, team)).join(' and ');
    const held = live.filter((each) => !switchable(each));
    const switchWay = held.length === 0
        ? `switch: ${ways.switchTo} ends ${names} and starts it`
        : `switch: end ${held.map((each) => `${liveNameOf(each, team)} first (${liveEndOf(each, team)})`).join(', and ')}`;
    return `${ways.starting} would start over ${names}, still on: the owner meets one at a time. Remind: ${ways.remind}; ${switchWay}`;
}
