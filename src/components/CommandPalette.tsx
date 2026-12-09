import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { fuzzyFilter } from '../lib/fuzzy';

export type PaletteCommand = { name: string; hint: string; run: () => void | Promise<void> };

type Props = {
  open: boolean;
  commands: PaletteCommand[];
  onClose: () => void;
};

/**
 * Command palette with fuzzy matching and full keyboard control.
 * Up/Down move the selection, Enter runs, Esc closes.
 */
export default function CommandPalette({ open, commands, onClose }: Props) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActive(0);
    }
  }, [open]);

  const items = useMemo(
    () => fuzzyFilter(commands, query, (c) => `${c.name} ${c.hint}`, 60),
    [commands, query],
  );

  useEffect(() => {
    setActive(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.children[active] as HTMLElement | undefined;
    el?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  if (!open) return null;

  const run = (i: number) => {
    const cmd = items[i];
    if (!cmd) return;
    onClose();
    void cmd.run();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => (items.length ? (a + 1) % items.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => (items.length ? (a - 1 + items.length) % items.length : 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      run(active);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Command palette" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>Command palette</span>
          <button className="btn btn-small btn-ghost" onClick={onClose}>Close</button>
        </div>
        <div className="modal-body">
          <input
            type="text"
            autoFocus
            placeholder="Search notes or type a command…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            aria-autocomplete="list"
            aria-controls="palette-list"
          />
          <ul className={`command-list ${query ? 'typing' : 'initial'}`} id="palette-list" ref={listRef} role="listbox">
            {items.map((c, i) => (
              <li
                key={`${c.name}-${i}`}
                className={i === active ? 'active' : ''}
                style={{ '--i': Math.min(i, 14) } as CSSProperties}
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onClick={() => run(i)}
              >
                <span className="cmd-name">{c.name}</span>
                <span className="cmd-hint">{c.hint}</span>
              </li>
            ))}
            {items.length === 0 && (
              <li>
                <span className="cmd-name muted">No matching command.</span>
              </li>
            )}
          </ul>
          <div className="help" style={{ marginTop: 12 }}>
            ↑↓ move · ↵ run · Esc close
          </div>
        </div>
      </div>
    </div>
  );
}
