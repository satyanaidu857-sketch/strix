import type { FileEntry } from '../lib/types';
import { isCanvas, isImage } from '../lib/api';

type Props = {
  entries: FileEntry[];
  activePath: string | null;
  onOpen: (e: FileEntry) => void;
  onToggle: (path: string) => void;
  expanded: Record<string, boolean>;
  level?: number;
};

/** Recursive vault tree. Folders toggle, files open. */
export default function FileTree({ entries, activePath, onOpen, onToggle, expanded, level = 0 }: Props) {
  return (
    <div>
      {entries.map((e) => {
        const isOpen = !!expanded[e.path];
        return (
          <div key={e.path}>
            <div
              className={`nav-item ${activePath === e.path ? 'active' : ''}`}
              style={{ paddingLeft: 10 + level * 14 }}
              onClick={() => (e.is_dir ? onToggle(e.path) : onOpen(e))}
              title={e.path}
            >
              {!e.is_dir && activePath === e.path ? (
                <span className="dot gold" />
              ) : (
                <span className="nav-icon">
                  {e.is_dir ? (isOpen ? '▾' : '▸') : isCanvas(e.path) ? '◇' : isImage(e.path) ? '▣' : '•'}
                </span>
              )}
              <span className="nav-text">{e.name}</span>
            </div>
            {e.is_dir && isOpen && e.children && (
              <FileTree
                entries={e.children}
                activePath={activePath}
                onOpen={onOpen}
                onToggle={onToggle}
                expanded={expanded}
                level={level + 1}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
