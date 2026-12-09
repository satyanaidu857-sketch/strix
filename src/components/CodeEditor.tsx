import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { EditorState, type Extension } from '@codemirror/state';
import {
  EditorView,
  keymap,
  placeholder as cmPlaceholder,
  drawSelection,
  highlightSpecialChars,
  dropCursor,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { search, searchKeymap } from '@codemirror/search';
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
  type Completion,
  type CompletionContext,
  type CompletionResult,
} from '@codemirror/autocomplete';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';

export type CodeEditorHandle = {
  insert: (text: string) => void;
  focus: () => void;
};

type Props = {
  value: string;
  onChange: (next: string) => void;
  noteNames: string[];
  tags: string[];
  placeholder?: string;
  onSave?: () => void;
};

const slashSnippets: { label: string; insert: string; detail: string }[] = [
  { label: 'Heading 1', insert: '# ', detail: '/h1' },
  { label: 'Heading 2', insert: '## ', detail: '/h2' },
  { label: 'Heading 3', insert: '### ', detail: '/h3' },
  { label: 'Bullet list', insert: '- ', detail: '/ul' },
  { label: 'Numbered list', insert: '1. ', detail: '/ol' },
  { label: 'Task', insert: '- [ ] ', detail: '/task' },
  { label: 'Quote', insert: '> ', detail: '/quote' },
  { label: 'Code block', insert: '```\n\n```', detail: '/code' },
  { label: 'Table', insert: '| Column | Column |\n| --- | --- |\n|  |  |', detail: '/table' },
  { label: 'Divider', insert: '---\n', detail: '/divider' },
  { label: 'Wikilink', insert: '[[]]', detail: '/link' },
  { label: 'Today', insert: new Date().toISOString().slice(0, 10), detail: '/date' },
];

function wikiCompletions(getNames: () => string[]): (ctx: CompletionContext) => CompletionResult | null {
  return (ctx) => {
    const before = ctx.matchBefore(/\[\[([^\]\n|#]*)$/);
    if (!before) return null;
    const typed = before.text.slice(2).toLowerCase();
    const options: Completion[] = getNames()
      .filter((n) => n.toLowerCase().includes(typed))
      .slice(0, 40)
      .map((n) => ({
        label: n,
        type: 'text',
        detail: 'note',
        apply: (view, _completion, from, to) => {
          const insert = `${n}]]`;
          view.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length } });
        },
      }));
    return { from: before.from + 2, options, validFor: /^[^\]\n|#]*$/ };
  };
}

function tagCompletions(getTags: () => string[]): (ctx: CompletionContext) => CompletionResult | null {
  return (ctx) => {
    const before = ctx.matchBefore(/(^|\s)#([A-Za-z0-9_\-/]*)$/);
    if (!before) return null;
    const typed = (before.text.match(/#([A-Za-z0-9_\-/]*)$/)?.[1] || '').toLowerCase();
    const options = getTags()
      .filter((tag) => tag.toLowerCase().includes(typed))
      .slice(0, 30)
      .map((tag) => ({ label: tag, type: 'keyword', detail: 'tag' }));
    const from = before.from + before.text.lastIndexOf('#') + 1;
    return { from, options, validFor: /^[A-Za-z0-9_\-/]*$/ };
  };
}

function slashCompletions(ctx: CompletionContext): CompletionResult | null {
  const line = ctx.state.doc.lineAt(ctx.pos);
  const before = line.text.slice(0, ctx.pos - line.from);
  if (!before.startsWith('/')) return null;
  const typed = before.slice(1).toLowerCase();
  const options = slashSnippets
    .filter((s) => s.detail.slice(1).includes(typed) || s.label.toLowerCase().includes(typed))
    .map((s) => ({
      label: s.detail,
      detail: s.label,
      type: 'keyword',
      apply: (view: EditorView, _c: Completion, from: number, to: number) => {
        view.dispatch({
          changes: { from, to, insert: s.insert },
          selection: { anchor: from + s.insert.length },
        });
      },
    }));
  return { from: line.from, options, validFor: /^\/[A-Za-z0-9]*$/ };
}

const strixHighlight = HighlightStyle.define([
  { tag: t.heading1, fontSize: '1.35em', fontWeight: '700', color: 'var(--text)' },
  { tag: t.heading2, fontSize: '1.2em', fontWeight: '700', color: 'var(--text)' },
  { tag: t.heading3, fontSize: '1.08em', fontWeight: '600', color: 'var(--text)' },
  { tag: t.heading4, fontWeight: '600', color: 'var(--text)' },
  { tag: [t.strong], fontWeight: '700', color: 'var(--text)' },
  { tag: [t.emphasis], fontStyle: 'italic' },
  { tag: [t.strikethrough], textDecoration: 'line-through', opacity: '0.75' },
  { tag: [t.link, t.url], color: 'var(--link)', textDecoration: 'underline' },
  { tag: [t.monospace], fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace', color: 'var(--teal-bright)' },
  { tag: [t.quote], color: 'var(--muted)', fontStyle: 'italic' },
  { tag: [t.list], color: 'var(--gold)' },
  { tag: [t.meta, t.processingInstruction], color: 'var(--muted)' },
]);

const strixTheme = EditorView.theme({
  '&': {
    color: 'var(--text)',
    backgroundColor: 'transparent',
    fontSize: 'var(--editor-font, 15.5px)',
    height: '100%',
  },
  '.cm-scroller': {
    fontFamily: 'Instrument Sans, ui-sans-serif, system-ui, sans-serif',
    lineHeight: '1.75',
    overflow: 'auto',
  },
  '.cm-content': { caretColor: 'var(--gold)', padding: '18px 4px 80px' },
  '.cm-line': { padding: '0 2px' },
  '&.cm-focused': { outline: 'none' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--gold)', borderLeftWidth: '2px' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
    backgroundColor: 'rgba(139,124,255,0.28)',
  },
  '.cm-activeLine': { backgroundColor: 'rgba(139,124,255,0.05)' },
  '.cm-selectionMatch': { backgroundColor: 'rgba(255,181,71,0.18)' },
  '.cm-searchMatch': { backgroundColor: 'rgba(255,181,71,0.28)', outline: '1px solid rgba(255,181,71,0.5)' },
  '.cm-tooltip': {
    background: 'var(--panel)',
    border: '1px solid var(--border)',
    borderRadius: '12px',
    color: 'var(--text)',
    boxShadow: '0 18px 40px rgba(0,0,0,0.35)',
    overflow: 'hidden',
  },
  '.cm-tooltip.cm-tooltip-autocomplete > ul': { fontFamily: 'Instrument Sans, sans-serif', maxHeight: '260px' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li': { padding: '6px 10px' },
  '.cm-tooltip-autocomplete ul li[aria-selected]': { background: 'var(--raised)', color: 'var(--text)' },
  '.cm-completionDetail': { color: 'var(--muted)', marginLeft: '8px', fontStyle: 'normal' },
  '.cm-panels': { background: 'var(--panel)', color: 'var(--text)', borderColor: 'var(--border)' },
  '.cm-panels.cm-panels-top': { borderBottom: '1px solid var(--border)' },
  '.cm-panel input, .cm-panel button': { fontFamily: 'inherit' },
  '.cm-placeholder': { color: 'var(--muted)', fontStyle: 'italic' },
});

const CodeEditor = forwardRef<CodeEditorHandle, Props>(function CodeEditor(
  { value, onChange, noteNames, tags, placeholder, onSave },
  ref,
) {
  const host = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const onSaveRef = useRef(onSave);
  const noteNamesRef = useRef(noteNames);
  const tagsRef = useRef(tags);
  onChangeRef.current = onChange;
  onSaveRef.current = onSave;
  noteNamesRef.current = noteNames;
  tagsRef.current = tags;

  useImperativeHandle(ref, () => ({
    insert(text: string) {
      const view = viewRef.current;
      if (!view) return;
      const { from, to } = view.state.selection.main;
      view.dispatch({ changes: { from, to, insert: text }, selection: { anchor: from + text.length } });
      view.focus();
    },
    focus() {
      viewRef.current?.focus();
    },
  }), []);

  useEffect(() => {
    const saveKey = {
      key: 'Mod-s',
      preventDefault: true,
      run: () => {
        onSaveRef.current?.();
        return true;
      },
    };
    const extensions: Extension[] = [
      history(),
      drawSelection(),
      dropCursor(),
      highlightSpecialChars(),
      EditorView.lineWrapping,
      markdown({ base: markdownLanguage, addKeymap: true }),
      syntaxHighlighting(strixHighlight),
      strixTheme,
      cmPlaceholder(placeholder || 'Start writing…  Type / for commands, [[ for links'),
      closeBrackets(),
      search({ top: true }),
      autocompletion({
        override: [
          slashCompletions,
          wikiCompletions(() => noteNamesRef.current),
          tagCompletions(() => tagsRef.current),
        ],
        icons: false,
      }),
      keymap.of([
        saveKey,
        ...closeBracketsKeymap,
        ...defaultKeymap,
        ...historyKeymap,
        ...searchKeymap,
        ...completionKeymap,
        indentWithTab,
      ]),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) onChangeRef.current(update.state.doc.toString());
      }),
    ];
    const state = EditorState.create({ doc: value, extensions });
    const view = new EditorView({ state, parent: host.current! });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // Created once; completions read from refs and value is synced below.
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (value !== current) {
      view.dispatch({ changes: { from: 0, to: current.length, insert: value } });
    }
  }, [value]);

  return <div className="cm-host" ref={host} />;
});

export default CodeEditor;
