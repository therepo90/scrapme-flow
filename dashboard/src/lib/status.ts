import { ATTEMPT_OUTCOME, RUN_STATUS, STEP_STATUS } from './models.ts';

/** Colour family per status (CSS variables in app.css). */
export type Tone = 'ok' | 'fail' | 'run' | 'wait' | 'idle';

/** How every run/step status and attempt outcome looks. */
export class Status {
  private static readonly TONES: Readonly<Record<string, Tone>> = {
    [RUN_STATUS.SUCCEEDED]: 'ok',
    [RUN_STATUS.FAILED]: 'fail',
    [RUN_STATUS.RUNNING]: 'run',
    [RUN_STATUS.RETRYING]: 'wait',
    [RUN_STATUS.QUEUED]: 'idle',
    [STEP_STATUS.PENDING]: 'idle',
    [ATTEMPT_OUTCOME.TIMEOUT]: 'wait',
  };

  public static tone(status: string): Tone {
    return Status.TONES[status] ?? 'idle';
  }

  public static isActive(status: string): boolean {
    return status === RUN_STATUS.RUNNING || status === RUN_STATUS.RETRYING || status === RUN_STATUS.QUEUED;
  }
}
