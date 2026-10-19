/**
 * What the monitor API returns. The shapes and the status values come from scrapme itself (type-only imports and
 * the status constants), so the dashboard can't drift from the library.
 */
export type { FlowRunDoc } from '../../../src/storage/storage.models.ts';
export type { Overview, RunSummary } from '../../../src/monitor/monitor.models.ts';
export type { AttemptReport, FlowAttemptReport, RunStatus, SerializedError, StepReport, StepStatus } from '../../../src/flow/flow.models.ts';
export { ATTEMPT_OUTCOME, RUN_STATUS, STEP_STATUS } from '../../../src/flow/flow.models.ts';
