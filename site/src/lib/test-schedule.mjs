import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { repositoryRoot } from './repository-root.mjs';
import { scheduleFor, measurementDates } from '../../../harness/cadence.mjs';

const read = file => JSON.parse(fs.readFileSync(new URL(file, repositoryRoot)));
const adapters = read('harness/providers.json');
const dates = measurementDates(fileURLToPath(new URL('data/runs/', repositoryRoot)));
export const testSchedule = scheduleFor(read('providers.json').map(p => p.id), adapters, dates);
for (const [id, row] of Object.entries(testSchedule)) {
  row.enrollment = adapters[id]?.benchmark_enrollment ?? (adapters[id] ? 'enrolled' : 'unconfigured');
  row.first_week = adapters[id]?.first_week ?? null;
}

export const refreshCadence = 'Quarterly refresh';
export const cadenceText = 'Benchmarks are dated measurements, refreshed quarterly and when new providers are added. Reproduce a workload explicitly with your own provider credentials; no automatic benchmark schedule is included.';
