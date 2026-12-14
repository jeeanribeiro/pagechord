<script lang="ts">
  import { onMount } from 'svelte';
  import { EditorView, basicSetup } from 'codemirror';
  import { javascript } from '@codemirror/lang-javascript';
  import { Compartment, Transaction } from '@codemirror/state';
  import { oneDark } from '@codemirror/theme-one-dark';
  import { linter } from '@codemirror/lint';
  import { parse } from 'acorn';
  let { value = $bindable(''), dark = false }: { value?: string; dark?: boolean } = $props();
  let host: HTMLDivElement;
  let editor: EditorView | undefined;
  const mode = new Compartment();
  onMount(() => {
    editor = new EditorView({
      parent: host,
      doc: value,
      extensions: [
        basicSetup,
        javascript(),
        mode.of(dark ? oneDark : []),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ 'aria-label': 'JavaScript source' }),
        linter((view) => {
          try {
            parse(view.state.doc.toString(), {
              ecmaVersion: 'latest',
              allowReturnOutsideFunction: true,
              allowAwaitOutsideFunction: true,
            });
            return [];
          } catch (e) {
            const from = Math.min(view.state.doc.length, (e as { pos: number }).pos || 0);
            return [
              {
                from,
                to: Math.min(from + 1, view.state.doc.length),
                severity: 'error',
                message: (e as Error).message,
              },
            ];
          }
        }),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) value = u.state.doc.toString();
        }),
      ],
    });
    return () => {
      editor?.destroy();
      editor = undefined;
    };
  });
  $effect(() => {
    const v = value;
    if (editor && v !== editor.state.doc.toString())
      editor.dispatch({
        changes: { from: 0, to: editor.state.doc.length, insert: v },
        annotations: Transaction.addToHistory.of(false),
      });
  });
  $effect(() => {
    const d = dark;
    editor?.dispatch({ effects: mode.reconfigure(d ? oneDark : []) });
  });
</script>

<div class="editor" class:dark bind:this={host} data-testid="code-editor"></div>
