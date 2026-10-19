<script lang="ts">
  import type { RunSummary } from './models.ts';
  import { Status } from './status.ts';

  /** The steps of a run as a row of dots: where the run is and what failed, at a glance. */
  let { steps }: { steps: RunSummary['steps'] } = $props();
</script>

<span class="dots">
  {#each steps as step (step.key)}
    <span class="dot {Status.tone(step.status)}" title="{step.key}: {step.status} ({step.attempts} attempts)"></span>
  {/each}
</span>

<style>
  .dots { display: inline-flex; gap: 4px; align-items: center; }
  .dot { width: 10px; height: 10px; border-radius: 50%; background: var(--idle-bg); border: 1px solid var(--line); }
  .ok { background: var(--ok); border-color: var(--ok); }
  .fail { background: var(--fail); border-color: var(--fail); }
  .run { background: var(--run); border-color: var(--run); animation: pulse 1.2s infinite; }
  .wait { background: var(--wait); border-color: var(--wait); }
  @keyframes pulse { 50% { transform: scale(0.7); } }
</style>
