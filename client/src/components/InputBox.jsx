import { useRef } from 'react';

export default function InputBox({ streaming, onSend, onStop }) {
  const textareaRef = useRef(null);

  const autoResize = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 160) + 'px';
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    } else if (e.key === 'Escape' && streaming) {
      e.preventDefault();
      onStop();
    }
  };

  const submit = () => {
    const el = textareaRef.current;
    if (!el || !el.value.trim() || streaming) return;
    onSend(el.value);
    el.value = '';
    autoResize();
    el.focus();
  };

  return (
    <div className="input-bar">
      <span className="prompt-char">&gt;</span>
      <textarea
        ref={textareaRef}
        rows={1}
        placeholder={streaming ? 'generating… (esc to stop)' : 'ask me anything…'}
        aria-label="chat message input"
        onKeyDown={handleKeyDown}
        onInput={autoResize}
        autoFocus
      />
      <button
        className="send-button"
        onClick={streaming ? onStop : submit}
        title={streaming ? 'stop (esc)' : 'send (enter)'}
      >
        {streaming ? '■ stop' : '↵ send'}
      </button>
    </div>
  );
}
