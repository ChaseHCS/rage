import { useEffect, useRef } from 'react';
import Message from './Message.jsx';

export default function MessageList({ messages, streaming }) {
  const scrollRef = useRef(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  return (
    <div className="messages" ref={scrollRef}>
      {messages.map((msg, i) => (
        <Message
          key={i}
          role={msg.role}
          content={msg.content}
          isStreaming={streaming && i === messages.length - 1 && msg.role === 'assistant'}
        />
      ))}
    </div>
  );
}
