<script lang="ts">
  import { Format } from './format.ts';
  import type { RunSummary } from './models.ts';
  import StatusBadge from './StatusBadge.svelte';
  import StepDots from './StepDots.svelte';

  let { runs, selected, onselect }: { runs: RunSummary[]; selected: string | null; onselect: (runId: string) => void } = $props();
</script>

<ul class="runs">
  {#each runs as run (run.runId)}
    <li>
      <button class:selected={run.runId === selected} onclick={() => onselect(run.runId)}>
        <span class="top">
          <strong>{run.flow}</strong>
          <StatusBadge status={run.status} />
        </span>
        <span class="mid">
          <StepDots steps={run.steps} />
          {#if run.currentStep}<code>{run.currentStep}</code>{/if}
        </span>
        <span class="bottom">
          <span>{Format.ago(run.createdAt)}</span>
          <span>attempt {run.flowAttempt}/{run.maxFlowAttempts}</span>
          <span>{Format.duration(run.durationMs)}</span>
        </span>
        {#if run.error}<span class="error">{run.error}</span>{/if}
      </button>
    </li>
  {:else}
    <li class="empty">No runs yet — schedule one with <code>scrapme.flow(…)</code>.</li>
  {/each}
</ul>

<style>
  .runs { list-style: none; margin: 0; padding: 0; }
  li + li { border-top: 1px solid var(--line); }
  button {
    display: grid;
    gap: 4px;
    width: 100%;
    padding: 10px 14px;
    text-align: left;
    background: none;
    border: 0;
    border-left: 3px solid transparent;
    cursor: pointer;
  }
  button:hover { background: var(--bg); }
  button.selected { background: var(--bg); border-left-color: var(--accent); }
  .top, .mid, .bottom { display: flex; gap: 10px; align-items: center; }
  .top { justify-content: space-between; }
  .bottom { color: var(--muted); font-size: 12px; }
  .mid code { color: var(--muted); }
  .error { color: var(--fail); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .empty { padding: 24px 14px; color: var(--muted); }
</style>
