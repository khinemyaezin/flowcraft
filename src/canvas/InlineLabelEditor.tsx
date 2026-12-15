import { useEffect, useRef, useState } from 'react';
import { Check, X } from 'lucide-react';

interface InlineLabelEditorProps {
  kind: 'node' | 'edge' | 'subgraph' | 'actor' | 'message' | 'note';
  initialValue: string;
  x: number;
  y: number;
  onSave: (value: string) => void;
  onCancel: () => void;
}

const LABELS: Record<
  InlineLabelEditorProps['kind'],
  { heading: string; placeholder: string; hint: string }
> = {
  node: { heading: 'Node label', placeholder: 'Node label', hint: 'Use <br/> or \\n for a new line' },
  edge: { heading: 'Edge label', placeholder: 'Optional label', hint: 'Enter to save' },
  subgraph: { heading: 'Group title', placeholder: 'Group title', hint: 'Enter to save' },
  actor: { heading: 'Participant', placeholder: 'Participant name', hint: 'Enter to save' },
  message: { heading: 'Message', placeholder: 'Message text', hint: 'Enter to save' },
  note: { heading: 'Note', placeholder: 'Note text', hint: 'Use <br/> or \\n for a new line' },
};

export function InlineLabelEditor({
  kind,
  initialValue,
  x,
  y,
  onSave,
  onCancel,
}: InlineLabelEditorProps) {
  const [value, setValue] = useState(initialValue);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const labels = LABELS[kind];

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.focus();
    textarea.select();
  }, []);

  const save = () => onSave(value);

  const left = Math.max(12, Math.min(x - 140, window.innerWidth - 320));
  const top = Math.max(12, Math.min(y - 24, window.innerHeight - 210));

  return (
    <div
      className="inline-label-editor"
      style={{ left, top }}
      onMouseDown={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div className="inline-label-editor-heading">
        {labels.heading}
      </div>
      <textarea
        ref={textareaRef}
        value={value}
        rows={3}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === 'Escape') {
            event.preventDefault();
            onCancel();
          } else if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            save();
          }
        }}
        placeholder={labels.placeholder}
      />
      <div className="inline-label-editor-footer">
        <span className="inline-label-editor-hint">{labels.hint}</span>
        <button type="button" className="icon-button small" onClick={onCancel} title="Cancel">
          <X size={15} />
        </button>
        <button type="button" className="button primary small" onClick={save}>
          <Check size={14} />
          Save
        </button>
      </div>
    </div>
  );
}
