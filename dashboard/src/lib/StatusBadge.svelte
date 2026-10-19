<script lang="ts">
  import { Status } from './status.ts';

  let { status }: { status: string } = $props();
  const tone = $derived(Status.tone(status));
</script>

<span class="badge {tone}" class:pulse={tone === 'run'}>{status}</span>

<style>
  .badge {
    display: inline-block;
    padding: 1px 8px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 600;
    text-transform: lowercase;
    white-space: nowrap;
  }
  .ok { background: var(--ok-bg); color: var(--ok); }
  .fail { background: var(--fail-bg); color: var(--fail); }
  .run { background: var(--run-bg); color: var(--run); }
  .wait { background: var(--wait-bg); color: var(--wait); }
  .idle { background: var(--idle-bg); color: var(--idle); }
  .pulse { animation: pulse 1.4s ease-in-out infinite; }
  @keyframes pulse { 50% { opacity: 0.55; } }
</style>
