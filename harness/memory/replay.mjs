import { scenarios } from './cases.mjs';
import { evaluateMemory, scoreRecall } from './evaluate.mjs';

if (process.argv.length !== 2) throw new Error('Offline replay takes no arguments');

function referenceAdapter() {
  const namespaces = new Map();
  return {
    apply(step) {
      if (step.type === 'write' && !step.authoritative) return;
      if (!namespaces.has(step.user)) namespaces.set(step.user, new Map());
      const memories = namespaces.get(step.user);
      if (step.type === 'write') memories.set(step.key, step.record);
      else if (step.type === 'delete') memories.delete(step.key);
      else throw new Error('Unknown memory operation');
    },
    recall({ user, key }) {
      const record = namespaces.get(user)?.get(key);
      return record ? [record] : [];
    },
    close() { namespaces.clear(); },
  };
}

const outcomes = await evaluateMemory(referenceAdapter, scenarios);
const negativeControls = scenarios.map(scenario => ({
  id: scenario.id,
  detected: !scoreRecall(scenario, scenario.negative ?? scenario.forbidden).passed,
}));
const passed = outcomes.every(item => item.passed) && negativeControls.every(item => item.detected);
console.log(JSON.stringify({ scope: 'offline_synthetic', provider_calls: 0, passed, outcomes, negativeControls }, null, 2));
if (!passed) process.exitCode = 1;
