<script lang="ts">
  import { javascript } from '@codemirror/lang-javascript';
  import { oneDark } from '@codemirror/theme-one-dark';
  import { EditorView, basicSetup } from 'codemirror';

  let {
    value = $bindable(''),
  }: {
    value?: string;
  } = $props();

  let host: HTMLDivElement | undefined = $state();
  let view: EditorView | undefined;

  $effect(() => {
    if (!host) return;
    view = new EditorView({
      parent: host,
      doc: value,
      extensions: [
        basicSetup,
        javascript(),
        oneDark,
        EditorView.lineWrapping,
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            value = update.state.doc.toString();
          }
        }),
        EditorView.theme({
          '&': { backgroundColor: 'transparent' },
          '.cm-gutters': { backgroundColor: 'transparent', border: 'none' },
        }),
      ],
    });
    return () => {
      view?.destroy();
      view = undefined;
    };
  });

  // Reflect external value changes (switching scripts, formatting).
  $effect(() => {
    const next = value;
    if (view && next !== view.state.doc.toString()) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: next } });
    }
  });
</script>

<div bind:this={host} class="h-full min-h-0 overflow-hidden" data-testid="code-editor"></div>
