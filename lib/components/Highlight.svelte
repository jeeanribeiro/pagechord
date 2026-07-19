<script lang="ts">
  let { text, indices = [] }: { text: string; indices?: number[] } = $props();

  const marked = $derived.by(() => {
    const set = new Set(indices);
    return [...text].map((ch, i) => ({ ch, hit: set.has(i) }));
  });
</script>

<span
  >{#each marked as part, i (i)}{#if part.hit}<mark
        class="rounded-[2px] bg-transparent font-semibold text-glow-500">{part.ch}</mark
      >{:else}{part.ch}{/if}{/each}</span
>
