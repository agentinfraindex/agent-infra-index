import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { scheduleFor, measurementDates } from '../../../harness/cadence.mjs';

const read = file => JSON.parse(fs.readFileSync(new URL('../../../' + file, import.meta.url)));
const adapters = read('harness/providers.json');
const dates = measurementDates(fileURLToPath(new URL('../../../data/runs/', import.meta.url)));
export const testSchedule = scheduleFor(read('providers.json').map(p => p.id), adapters, dates);
for (const [id, row] of Object.entries(testSchedule)) {
  row.enrollment = adapters[id]?.benchmark_enrollment ?? (adapters[id] ? 'enrolled' : 'unconfigured');
  row.first_week = adapters[id]?.first_week ?? null;
}

export const weeklyBatchTime = 'unscheduled';
export const cadenceText = 'This repository contains dated public measurements. Reproduce a workload explicitly with your own provider credentials; no automatic benchmark schedule is included.';
