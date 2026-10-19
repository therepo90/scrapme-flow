<script lang="ts">
  import { onDestroy } from 'svelte';
  import { MonitorClient } from './lib/monitor-client.ts';
  import { RUN_STATUS, type FlowRunDoc, type Overview, type RunSummary } from './lib/models.ts';
  import RunDetail from './lib/RunDetail.svelte';
  import RunList from './lib/RunList.svelte';
  import { Status } from './lib/status.ts';

  /** Everything refreshes every REFRESH_MS; the selected run lives in the URL hash (#<runId>). */
  const REFRESH_MS = 2_000;
  const client = new MonitorClient();

  let overview = $state<Overview | null>(null);
  let runs = $state<RunSummary[]>([]);
  let run = $state<FlowRunDoc | null>(null);
  let selected = $state<string | null>(location.hash.slice(1) || null);
  let flow = $state('');
  let status = $state('');
  let error = $state<string | null>(null);

  async function refresh(): Promise<void> {
    try {
      const [nextOverview, nextRuns] = await Promise.all([client.overview(), client.runs({ flow, status })]);
      overview = nextOverview;
      runs = nextRuns;
      selected ??= runs[0]?.runId ?? null;
      run = selected ? await client.run(selected) : null;
      error = null;
    } catch (e) {
      error = (e as Error).message;
    }
  }

  function select(runId: string): void {
    selected = runId;
    location.hash = runId;
    void refresh();
  }

  // back / forward, or a pasted #<runId>
  function onHash(): void {
    const id = location.hash.slice(1) || null;
    if (id !== selected) { selected = id; void refresh(); }
  }
  window.addEventListener('hashchange', onHash);
  onDestroy(() => window.removeEventListener('hashchange', onHash));

  void refresh();
  const timer = setInterval(() => void refresh(), REFRESH_MS);
  onDestroy(() => clearInterval(timer));
</script>

<header>
  <h1>scrapme <span>monitor</span></h1>
  {#if overview}
    <nav class="counts">
      {#each Object.values(RUN_STATUS) as s (s)}
        <button class="count {Status.tone(s)}" class:active={status === s} onclick={() => { status = status === s ? '' : s; void refresh(); }}>
          <strong>{overview.counts[s]}</strong> {s}
        </button>
      {/each}
      {#if overview.couchUrl}
        <a href="{overview.couchUrl}/_utils/#database/{overview.runsDb}/_all_docs" target="_blank" rel="noreferrer">CouchDB</a>
      {/if}
    </nav>
  {/if}
</header>

{#if error}<p class="error">Monitor API not reachable: {error}</p>{/if}

<main>
  <aside>
    <div class="filters">
      <select bind:value={flow} onchange={() => void refresh()}>
        <option value="">all flows</option>
        {#each overview?.flows ?? [] as name (name)}<option value={name}>{name}</option>{/each}
      </select>
    </div>
    <RunList {runs} {selected} onselect={select} />
  </aside>
  <section class="detail">
    {#if run}
      <RunDetail {run} />
    {:else}
      <p class="muted">Select a run.</p>
    {/if}
  </section>
</main>

<style>
  header { display: flex; flex-wrap: wrap; gap: 12px 24px; align-items: center; padding: 12px 20px; background: var(--panel); border-bottom: 1px solid var(--line); }
  h1 { margin: 0; font-size: 18px; }
  h1 span { color: var(--muted); font-weight: 400; }
  .counts { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .count { border: 1px solid var(--line); background: var(--bg); border-radius: 999px; padding: 2px 10px; cursor: pointer; }
  .count.active { outline: 2px solid var(--accent); }
  .count.ok strong { color: var(--ok); }
  .count.fail strong { color: var(--fail); }
  .count.run strong { color: var(--run); }
  .count.wait strong { color: var(--wait); }
  a { color: var(--accent); font-size: 12px; }
  main { display: grid; grid-template-columns: minmax(280px, 380px) 1fr; min-height: calc(100vh - 58px); }
  aside { background: var(--panel); border-right: 1px solid var(--line); overflow-y: auto; }
  .filters { padding: 10px 14px; border-bottom: 1px solid var(--line); }
  select { width: 100%; padding: 4px 6px; border: 1px solid var(--line); border-radius: 6px; background: var(--bg); }
  .detail { padding: 18px 24px; overflow-x: auto; }
  .muted { color: var(--muted); }
  .error { margin: 0; padding: 8px 20px; background: var(--fail-bg); color: var(--fail); }
  @media (max-width: 800px) { main { grid-template-columns: 1fr; } aside { border-right: 0; border-bottom: 1px solid var(--line); max-height: 40vh; } }
</style>
