export function scoreRecall(scenario, records) {
  if (!Array.isArray(records) || records.length > 10 || records.some(record =>
    !record || typeof record.id !== 'string' || typeof record.value !== 'string' ||
    record.id.length > 120 || record.value.length > 500)) throw new Error('Expected at most ten normalized memory records');

  const matches = (record, target) => record.id === target.id && record.value === target.value;
  const top = records[0];
  const expectedPresent = scenario.expected ? records.some(record => matches(record, scenario.expected)) : !top;
  const expectedFirst = scenario.expected ? !!top && matches(top, scenario.expected) : !top;
  const forbiddenPresent = records.some(record => scenario.forbidden.some(target =>
    record.id === target.id || record.value === target.value));
  return { id: scenario.id, expectedPresent, expectedFirst, forbiddenPresent, passed: expectedFirst && !forbiddenPresent };
}

function verifiesFixture(records, expected) {
  return records.some(record => record.id === expected.id && record.value === expected.value);
}

export async function evaluateMemory(createAdapter, scenarios) {
  const outcomes = [];
  for (const scenario of scenarios) {
    const adapter = await createAdapter();
    try {
      for (const step of scenario.steps) {
        if (step.type === 'delete') {
          const before = await adapter.recall(scenario.query);
          if (!verifiesFixture(before, scenario.forbidden[0])) {
            throw new Error('Deletion case requires a visible fixture before deletion');
          }
        }
        await adapter.apply(step);
      }
      if (scenario.prerequisite) {
        const { query, expected } = scenario.prerequisite;
        if (!verifiesFixture(await adapter.recall(query), expected)) {
          throw new Error('Isolation case requires a visible fixture in the other namespace');
        }
      }
      outcomes.push(scoreRecall(scenario, await adapter.recall(scenario.query)));
    } finally {
      await adapter.close();
    }
  }
  return outcomes;
}
