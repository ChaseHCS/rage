import { memo } from 'react';
import ReactMarkdown from 'react-markdown';

// Memoized: old messages' props are referentially stable, so streaming
// tokens only re-render the final message instead of re-parsing markdown
// for the whole history on every token.
function Message({ role, content, isStreaming }) {
  if (role === 'user') {
    return (
      <div className="message user">
        <span className="prompt-char">&gt;</span>
        <span className="message-text">{content}</span>
      </div>
    );
  }

  return (
    <div className="message assistant">
      <span className="marker">●</span>
      <div className="message-body">
        <ReactMarkdown>{content}</ReactMarkdown>
        {isStreaming && <span className="cursor">▋</span>}
      </div>
    </div>
  );
}

export default memo(Message);
