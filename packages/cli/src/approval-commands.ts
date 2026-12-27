import { createInterface } from 'node:readline/promises';
import { stateDir } from '@studiomate/ableton';
import { ProposalStore } from '@studiomate/core';

export async function runApprovalCommand(command: string, id: string | undefined): Promise<void> {
  const store = new ProposalStore(stateDir());

  if (command === 'list') {
    for (const { requestId, operation, input, approved } of store.list()) {
      console.log(JSON.stringify({ requestId, operation, input, approved }));
    }
    return;
  }

  const proposal = id ? store.get(id) : undefined;
  if (!proposal) throw new Error('No pending proposal with that id (they expire in 10 minutes)');

  if (command === 'reject') {
    store.remove(proposal.requestId);
    console.log('Rejected.');
    return;
  }
  if (command !== 'approve') throw new Error('Use: approvals list|approve <id>|reject <id>');

  // A person at a terminal must answer: piped or scripted input is refused.
  if (!process.stdin.isTTY) throw new Error('Approval needs an interactive terminal');
  console.log(`${proposal.operation} ${JSON.stringify(proposal.input)}`);
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await terminal.question('Type "yes" to approve: ');
  terminal.close();
  if (answer.trim() !== 'yes') {
    console.log('Not approved.');
    return;
  }
  store.approve(proposal.requestId);
  console.log('Approved. Ask the assistant to repeat the same request.');
}
