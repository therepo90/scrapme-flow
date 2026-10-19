/**
 * What the monitor API returns. The run shapes and status values come from scrapme itself (`scrapme-flow/models`:
 * constants and types only, no Node code), the API shapes from the monitor's server — so neither can drift.
 */
export type { AttemptReport, FlowAttemptReport, FlowRunDoc, RunStatus, SerializedError, StepReport, StepStatus } from 'scrapme-flow/models';
export { ATTEMPT_OUTCOME, RUN_STATUS, STEP_STATUS } from 'scrapme-flow/models';
export type { Overview, RunSummary } from '../../../src/monitor.models.ts';
