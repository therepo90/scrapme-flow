/**
 * `scrapme-flow/models`: the shapes and constants of what scrapme stores, without the library itself (no Node-only
 * imports) — for apps that only read runs, e.g. the scrapme monitor and its browser dashboard.
 *
 *   import { RUN_STATUS, RunDocIds, type FlowRunDoc } from 'scrapme-flow/models';
 */
export { ATTEMPT_OUTCOME, ERROR_CODE, FINAL_RUN_STATUSES, RUN_STATUS, STEP_STATUS, VALUE_TYPE } from './flow/flow.models.js';
export type { AttemptOutcome, AttemptReport, ErrorCode, FlowAttemptReport, RunStatus, SerializedError, StepReport, StepStatus } from './flow/flow.models.js';
export { DOC_TYPE } from './storage/storage.models.js';
export type { FlowRunDoc } from './storage/storage.models.js';
export { RunDocIds } from './storage/run-doc-ids.js';
