import { forwardRef, lazy, Suspense } from 'react';
import type { CodeEditorHandle } from './CodeEditor';
import type { Tab } from '../lib/types';

const CodeEditor = lazy(() => import('./CodeEditor'));

type Props = {
  tabs: Tab[];
  activeTabId: string | null;
  activePath: string | null;
  content: string;
  isDirty: boolean;
  noteTitle: string;
  showPreview: boolean;
  rendered: string;
  activeIsImage: boolean;
  bookmarks: string[];
  noteNames: string[];
  tags: string[];
  linkCount: number;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onContentChange: (next: string) => void;
  onPreviewClick: (e: React.MouseEvent) => void;
  onSave: () => void;
  onToggleBookmark: () => void;
  onTogglePreview: () => void;
  onTitleChange: (title: string) => void;
};

/**
 * The writing surface: note tabs, format toolbar, title, live markdown preview
 * and the CodeMirror editor with wikilink/tag/slash completion.
 */
const EditorPane = forwardRef<CodeEditorHandle, Props>(function EditorPane(
  {
    tabs,
    activeTabId,
    activePath,
    content,
    isDirty,
    noteTitle,
    showPreview,
    rendered,
    activeIsImage,
    bookmarks,
    noteNames,
    tags,
    linkCount,
    onSelectTab,
    onCloseTab,
    onContentChange,
    onPreviewClick,
    onSave,
    onToggleBookmark,
    onTogglePreview,
    onTitleChange,
  },
  ref,
) {
  const insert = (text: string) => {
    if (ref && 'current' in ref) ref.current?.insert(text);
  };
  return (
    <>
      <div className="tabs" aria-label="Open notes">
        {tabs.filter((t) => t.kind === 'note').slice(0, 8).map((t) => (
          <button
            key={t.id}
            className={`tab ${t.id === activeTabId ? 'active' : ''}`}
            onClick={() => onSelectTab(t.id)}
            type="button"
          >
            {t.title}
            <span
              className="tab-close"
              role="button"
              aria-label={`Close ${t.title}`}
              onClick={(e) => {
                e.stopPropagation();
                onCloseTab(t.id);
              }}
            >
              ×
            </span>
          </button>
        ))}
      </div>
      <div className="editor-body">
        <div className="editor-inner">
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <div className="toolbar" aria-label="Formatting toolbar">
              <button className="tool" type="button" title="Bold" onClick={() => insert('**bold**')}>
                <strong>B</strong>
              </button>
              <button className="tool" type="button" title="Italic" onClick={() => insert('*italic*')}>
                <em>I</em>
              </button>
              <button className="tool" type="button" title="Heading" onClick={() => insert('\n## ')}>H2</button>
              <button className="tool" type="button" title="List" onClick={() => insert('\n- ')}>List</button>
              <button className="tool" type="button" title="Task" onClick={() => insert('\n- [ ] ')}>Task</button>
              <button className="tool" type="button" title="Wikilink" onClick={() => insert('[[]]')}>Link note</button>
              <button className="tool" type="button" title="Code block" onClick={() => insert('\n```\n\n```')}>Code</button>
              <button className="tool" type="button" onClick={onTogglePreview}>{showPreview ? 'Edit' : 'Preview'}</button>
            </div>
          </div>

          <input
            className="note-title-input"
            value={noteTitle}
            onChange={(e) => onTitleChange(e.target.value)}
            placeholder="Untitled note"
          />
          <div className="note-meta">
            <span>{isDirty ? 'Unsaved changes' : 'Saved locally'}</span>
            <span>{linkCount} links</span>
            {activePath && <span className="note-tag">{activePath.split(/[/\\]/).pop()}</span>}
            {activePath && (
              <button className="mini-btn" onClick={onToggleBookmark}>
                {bookmarks.includes(activePath) ? 'Bookmarked' : 'Bookmark'}
              </button>
            )}
            {activePath && <button className="mini-btn" onClick={onSave}>Save</button>}
          </div>

          {activeIsImage ? (
            <div className="note-content muted">Image file: {activePath}</div>
          ) : showPreview ? (
            <div className="preview-pane note-content" onClick={onPreviewClick}>
              {content ? (
                <div dangerouslySetInnerHTML={{ __html: rendered }} />
              ) : (
                <p className="muted">
                  Start writing. Use <code>[[wikilinks]]</code> to connect notes.
                </p>
              )}
            </div>
          ) : (
            <Suspense fallback={<div className="cm-host cm-loading">Loading editor…</div>}>
              <CodeEditor
                ref={ref}
                value={content}
                onChange={onContentChange}
                noteNames={noteNames}
                tags={tags}
                onSave={onSave}
                placeholder="Start writing…  Type / for commands, [[ for links, # for tags"
              />
            </Suspense>
          )}
        </div>
      </div>
    </>
  );
});

export default EditorPane;
