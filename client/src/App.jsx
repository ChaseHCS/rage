import { useEffect } from 'react';
import AsciiHeader from './components/AsciiHeader.jsx';
import MessageList from './components/MessageList.jsx';
import InputBox from './components/InputBox.jsx';
import { useChat } from './hooks/useChat.js';

export default function App() {
  const { messages, streaming, error, send, stop, clear } = useChat();

  // Esc stops generation no matter where focus is.
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && streaming) stop();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [streaming, stop]);

  return (
    <div className="terminal">
      <div className="panel">
        <AsciiHeader />
        <MessageList messages={messages} streaming={streaming} />
        {error && (
          <div className="error-line" role="alert">
            error: {error}
          </div>
        )}
        <InputBox streaming={streaming} onSend={send} onStop={stop} />
        <div className="footer-bar">
          <span className="hint">enter to send · shift+enter for newline · esc to stop</span>
          <button className="clear-button" onClick={clear}>
            clear
          </button>
        </div>
      </div>
    </div>
  );
}
