<script lang="ts">
  import { Format } from './format.ts';
  import { RUN_STATUS, type FlowRunDoc, type StepReport } from './models.ts';
  import { Status } from './status.ts';
  import StatusBadge from './StatusBadge.svelte';

  /** One run: the pipeline of its steps, the flow attempts, and the attempts of a step. */
  let { run }: { run: FlowRunDoc } = $props();
  let openStep = $state<string | null>(null);

  const step = $derived<StepReport | undefined>(run.steps.find((s) => s.key === (openStep ?? run.currentStep ?? run.steps[0]?.key)));
</script>

<section class="head">
  <div>
    <h2>{run.flow} <StatusBadge status={run.status} /></h2>
    <code class="muted">{run.runId}</code>
  </div>
  <dl>
    <div><dt>created</dt><dd>{Format.ago(run.createdAt)}</dd></div>
    <div><dt>duration</dt><dd>{Format.duration(run.durationMs)}</dd></div>
    <div><dt>flow attempt</dt><dd>{run.flowAttempts.length}/{run.maxFlowAttempts}</dd></div>
  </dl>
</section>

{#if run.error}
  <p class="error-box"><strong>{run.error.name}{run.error.code ? ' ' + run.error.code : ''}</strong> at <code>{run.error.step}</code>: {run.error.message}</p>
{/if}

<h3>Steps</h3>
<ol class="pipeline">
  {#each run.steps as s, i (s.key)}
    <li>
      <button class="step {Status.tone(s.status)}" class:open={step?.key === s.key} onclick={() => (openStep = s.key)}>
        <span class="n">{i + 1}</span>
        <span class="name">{s.key}</span>
        <span class="cmd">{s.command}</span>
        <span class="meta">
          <StatusBadge status={s.status} />
          <span>{s.attempts.length} {s.attempts.length === 1 ? 'attempt' : 'attempts'}</span>
          {#if s.durationMs !== undefined}<span>{Format.duration(s.durationMs)}</span>{/if}
        </span>
      </button>
    </li>
  {/each}
</ol>

<h3>Flow attempts <span class="muted">(pg-boss job; a retry runs the whole flow again)</span></h3>
<table>
  <thead><tr><th>#</th><th>started</th><th>outcome</th><th>error</th></tr></thead>
  <tbody>
    {#each run.flowAttempts as a (a.attempt)}
      <tr>
        <td>{a.attempt}</td>
        <td>{Format.time(a.startedAt)}</td>
        <td>{#if a.outcome}<StatusBadge status={a.outcome} />{:else}<StatusBadge status={RUN_STATUS.RUNNING} />{/if}</td>
        <td class="err">{a.error?.message ?? ''}</td>
      </tr>
    {:else}
      <tr><td colspan="4" class="muted">waiting in the queue</td></tr>
    {/each}
  </tbody>
</table>

{#if step}
  <h3>Step <code>{step.key}</code> — attempts</h3>
  <table>
    <thead><tr><th>flow</th><th>#</th><th>started</th><th>took</th><th>outcome</th><th>error</th></tr></thead>
    <tbody>
      {#each step.attempts as a, i (i)}
        <tr>
          <td>{a.flowAttempt}</td>
          <td>{a.attempt}</td>
          <td>{Format.time(a.startedAt)}</td>
          <td>{Format.duration(a.durationMs)}</td>
          <td><StatusBadge status={a.outcome} /></td>
          <td class="err">{a.error ? (a.error.code ? a.error.code + ': ' : '') + a.error.message : ''}{a.retryInMs ? ' (retry in ' + Format.duration(a.retryInMs) + ')' : ''}</td>
        </tr>
      {:else}
        <tr><td colspan="6" class="muted">not started</td></tr>
      {/each}
    </tbody>
  </table>
  {#if step.output !== undefined}
    <details>
      <summary>output (shortened)</summary>
      <pre>{Format.json(step.output)}</pre>
    </details>
  {/if}
{/if}

<details>
  <summary>input</summary>
  <pre>{Format.json(run.input)}</pre>
</details>

<style>
  .head { display: flex; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
  h2 { margin: 0 0 4px; display: flex; gap: 10px; align-items: center; }
  h3 { margin: 22px 0 8px; font-size: 14px; }
  dl { display: flex; gap: 18px; margin: 0; }
  dt { color: var(--muted); font-size: 12px; }
  dd { margin: 0; font-weight: 600; }
  .muted { color: var(--muted); font-weight: 400; }
  .fail { color: var(--fail); }
  .error-box { background: var(--fail-bg); color: var(--fail); padding: 10px 12px; border-radius: 8px; margin: 14px 0 0; }
  .pipeline { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 8px 0; }
  .pipeline li { display: flex; align-items: center; }
  .pipeline li + li::before { content: '→'; color: var(--muted); padding: 0 8px; }
  .step {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 2px 8px;
    min-width: 170px;
    padding: 10px 12px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-top: 4px solid var(--idle);
    border-radius: 8px;
    text-align: left;
    cursor: pointer;
  }
  .step.open { box-shadow: 0 0 0 2px var(--accent); }
  .step.ok { border-top-color: var(--ok); }
  .step.fail { border-top-color: var(--fail); }
  .step.run { border-top-color: var(--run); }
  .step.wait { border-top-color: var(--wait); }
  .n { grid-row: span 2; color: var(--muted); font-weight: 700; }
  .name { font-weight: 600; }
  .cmd { color: var(--muted); font-size: 12px; font-family: var(--mono); }
  .meta { grid-column: 1 / -1; display: flex; gap: 8px; align-items: center; color: var(--muted); font-size: 12px; margin-top: 4px; }
  table { width: 100%; border-collapse: collapse; background: var(--panel); border: 1px solid var(--line); border-radius: 8px; }
  th, td { padding: 6px 10px; text-align: left; border-bottom: 1px solid var(--line); vertical-align: top; }
  th { color: var(--muted); font-weight: 500; font-size: 12px; }
  .err { color: var(--fail); max-width: 520px; overflow-wrap: anywhere; }
  details { margin-top: 14px; }
  pre { background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 10px; overflow: auto; max-height: 320px; }
</style>
