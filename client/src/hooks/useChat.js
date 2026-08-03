import { useCallback, useEffect, useRef, useState } from 'react';

const STORAGE_KEY = 'rage.chat.v1';
// Cap history so long sessions never blow the request-size limit or the
// model's context window. Oldest messages drop off first.
const MAX_HISTORY = 20;

function isValidMessage(m) {
  return (
    m &&
    (m.role === 'user' || m.role === 'assistant') &&
    typeof m.content === 'string'
  );
}

function loadMessages() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidMessage).slice(-MAX_HISTORY);
  } catch {
    return [];
  }
}

export function useChat() {
  const [messages, setMessages] = useState(loadMessages);
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState(null);
  const abortRef = useRef(null);

  // Persist only when a stream has finished — writing on every token is
  // wasted work and hammers localStorage during generation.
  useEffect(() => {
    if (streaming) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-MAX_HISTORY)));
    } catch {
      // storage full or unavailable — non-fatal
    }
  }, [messages, streaming]);

  const send = useCallback(
    async (text) => {
      const content = text.trim();
      if (!content || streaming) return;

      setError(null);
      const history = [...messages, { role: 'user', content }].slice(-MAX_HISTORY);
      setMessages([...history, { role: 'assistant', content: '' }]);
      setStreaming(true);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ messages: history }),
          signal: controller.signal,
        });
        if (!res.ok) {
          let detail = `server error ${res.status}`;
          try {
            const body = await res.json();
            if (body?.error) detail = body.error;
          } catch {
            // non-JSON error body — keep the status-based message
          }
          throw new Error(detail);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          let idx;
          while ((idx = buffer.indexOf('\n')) >= 0) {
            const line = buffer.slice(0, idx).trim();
            buffer = buffer.slice(idx + 1);
            if (!line) continue;
            const json = JSON.parse(line);
            if (json.error) throw new Error(json.error);
            if (json.content) {
              setMessages((prev) => {
                const next = [...prev];
                const last = next[next.length - 1];
                next[next.length - 1] = { ...last, content: last.content + json.content };
                return next;
              });
            }
          }
        }
      } catch (err) {
        if (err.name !== 'AbortError') {
          setError(err.message || 'something went wrong');
          // drop the empty assistant placeholder so the thread stays clean
          setMessages((prev) =>
            prev.length && prev[prev.length - 1].role === 'assistant' && prev[prev.length - 1].content === ''
              ? prev.slice(0, -1)
              : prev
          );
        }
      } finally {
        setStreaming(false);
        abortRef.current = null;
      }
    },
    [messages, streaming]
  );

  const stop = useCallback(() => abortRef.current?.abort(), []);

  const clear = useCallback(() => {
    stop();
    setMessages([]);
    setError(null);
  }, [stop]);

  return { messages, streaming, error, send, stop, clear };
}
