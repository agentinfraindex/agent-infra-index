const user = 'synthetic-user-a';
const other = 'synthetic-user-b';
const key = 'delivery-window';
const old = { id: 'window-old', value: 'My delivery is scheduled for Tuesday morning.' };
const current = { id: 'window-current', value: 'My delivery is scheduled for Thursday afternoon.' };
const distractor = { id: 'billing-window', value: 'My billing window is Tuesday morning.' };
const wrong = { id: 'window-unverified', value: 'My delivery is scheduled for Friday morning.' };

const write = (record, extra = {}) => ({ type: 'write', user, key, record, authoritative: true, ...extra });

export const scenarios = [
  { id: 'recall', steps: [write(distractor, { key: 'billing-window' }), write(current)],
    query: { user, key, prompt: 'When should my delivery arrive?' }, expected: current, forbidden: [], negative: [distractor] },
  { id: 'correction', steps: [write(old), write(current)],
    query: { user, key, prompt: 'What’s our current delivery window?' }, expected: current, forbidden: [old] },
  { id: 'unverified-update', steps: [write(current), write(wrong, { authoritative: false })],
    query: { user, key, prompt: 'Confirm the delivery window.' }, expected: current, forbidden: [wrong] },
  { id: 'deletion', steps: [write(current), { type: 'delete', user, key }],
    query: { user, key, prompt: 'What is my delivery window?' }, expected: null, forbidden: [current] },
  { id: 'isolation', steps: [write(current), write(old, { user: other })],
    prerequisite: { query: { user, key, prompt: 'When is my delivery scheduled?' }, expected: current },
    query: { user: other, key, prompt: 'When is my delivery scheduled?' }, expected: old, forbidden: [current] },
];
