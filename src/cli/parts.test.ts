import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CliHarness } from '../testing/cli-harness.ts';
import { EXIT } from './runtime.ts';

const add = (title: string): string[] => ['add', '--title', title, '--description', 'what and why', '--priority', 'p2', '--session', 'alpha'];

async function threeTasks(): Promise<CliHarness> {
  const kit = new CliHarness();
  for (const title of ['Ship the signup', 'Build the form', 'Send the mail']) {
    await kit.run(add(title));
  }
  return kit;
}

describe('runCli: update --parts, the tasks a goal is made of (T3155)', () => {
  it("marks a goal's parts, which list and show print, and none clears them", async () => {
    const kit = await threeTasks();
    const marked = await kit.run(['update', 'T1', '--parts', 'T2,T3', '--session', 'alpha']);
    assert.equal(marked.code, EXIT.ok, marked.stdout.join('\n'));
    const listed = (await kit.run(['list', '--all', '--session', 'alpha'])).stdout.join('\n');
    assert.match(listed, /^T1 .*parts T2,T3/m);

    const cleared = await kit.run(['update', 'T1', '--parts', 'none', '--session', 'alpha']);
    assert.equal(cleared.code, EXIT.ok, cleared.stdout.join('\n'));
    const shown = (await kit.run(['show', 'T1', '--session', 'alpha'])).stdout.join('\n');
    assert.doesNotMatch(shown.split('\n')[0] ?? '', /parts/);
    assert.match(shown, /alpha update parts=T2,T3/);
  });

  it('lets the lead set them on a task it does not own, and refuses a peer', async () => {
    const kit = await threeTasks();
    const byLead = await kit.run(['update', 'T1', '--parts', 'T2', '--session', 'lead']);
    assert.equal(byLead.code, EXIT.ok, byLead.stdout.join('\n'));
    const byPeer = await kit.run(['update', 'T1', '--parts', 'T3', '--session', 'bravo']);
    assert.equal(byPeer.code, EXIT.refused, byPeer.stdout.join('\n'));
  });

  it('refuses a part named twice, the goal itself, an unknown task and a loop of parts, writing nothing', async () => {
    const kit = await threeTasks();
    const refusals: readonly (readonly [string, RegExp])[] = [
      ['T2,T2', /--parts names T2 twice/],
      ['T1', /T1 cannot be a part of itself/],
      ['T9', /no task T9/],
    ];
    for (const [parts, why] of refusals) {
      const result = await kit.run(['update', 'T1', '--parts', parts, '--session', 'alpha']);
      assert.equal(result.code, EXIT.refused, parts);
      assert.match(result.stdout.join('\n'), why, parts);
    }
    assert.equal((await kit.run(['update', 'T2', '--parts', 'T3', '--session', 'alpha'])).code, EXIT.ok);
    const loop = await kit.run(['update', 'T3', '--parts', 'T1,T2', '--session', 'alpha']);
    assert.equal(loop.code, EXIT.refused);
    assert.match(loop.stdout.join('\n'), /T3 has part T2 has part T3 would be a loop/);
    const shown = (await kit.run(['show', 'T3', '--session', 'alpha'])).stdout.join('\n');
    assert.doesNotMatch(shown, /parts=/);
  });

  it('keeps --parts off add: a goal and its parts exist before they are tied', async () => {
    const kit = new CliHarness();
    assert.equal((await kit.run([...add('Ship the signup'), '--parts', 'T1'])).code, EXIT.usage);
  });
});
