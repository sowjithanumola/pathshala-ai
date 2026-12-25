import { FormEvent, useEffect, useRef, useState } from 'react';
import { Bot, BookOpen, ChevronRight, Lightbulb, MessageCircle, Plus, Send, Sparkles, Trash2, UserRound } from 'lucide-react';

type Message = { role: 'user' | 'assistant'; content: string };

const suggestions = [
  { icon: BookOpen, text: 'Explain photosynthesis simply' },
  { icon: Lightbulb, text: 'Help me understand fractions' },
  { icon: Sparkles, text: 'Create a short quiz about space' }
];

export default function AITutor({ language }: { language: string }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, loading]);

  async function sendMessage(event?: FormEvent, prompt?: string) {
    event?.preventDefault();
    const text = (prompt ?? input).trim();
    if (!text || loading) return;

    const nextMessages: Message[] = [...messages, { role: 'user', content: text }];
    setMessages(nextMessages);
    setInput('');
    setError('');
    setLoading(true);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: nextMessages.slice(-20) })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error || 'The tutor could not respond. Please try again.');
      if (typeof data.answer !== 'string' || !data.answer.trim()) throw new Error('The tutor returned an empty answer. Please try again.');
      setMessages(current => [...current, { role: 'assistant', content: data.answer }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
      inputRef.current?.focus();
    }
  }

  function startNewChat() {
    if (loading) return;
    setMessages([]);
    setError('');
    setInput('');
    inputRef.current?.focus();
  }

  return (
    <section className="ai-tutor">
      <div className="ai-tutor-top">
        <div className="ai-tutor-identity">
          <span className="ai-tutor-mark"><Bot size={21}/></span>
          <div><span className="eyebrow">GEMINI-POWERED LEARNING</span><h1>AI Tutor</h1><p>Your personal study companion · Reply language: {language}</p></div>
        </div>
        <button className="secondary ai-new-chat" onClick={startNewChat} disabled={loading}><Plus size={15}/> New chat</button>
      </div>

      <div className="ai-chat-window" aria-live="polite">
        {messages.length === 0 ? (
          <div className="ai-empty-state">
            <span className="ai-empty-icon"><Sparkles size={25}/></span>
            <h2>What are we learning today?</h2>
            <p>Ask a question, explore a tricky topic, or practise what you have learned. I’ll explain it one step at a time.</p>
            <div className="ai-suggestions">
              {suggestions.map(({ icon: Icon, text }) => <button key={text} onClick={() => void sendMessage(undefined, text)} disabled={loading}><Icon size={16}/><span>{text}</span><ChevronRight size={14}/></button>)}
            </div>
          </div>
        ) : (
          <div className="ai-message-list">
            {messages.map((message, index) => (
              <article className={message.role === 'user' ? 'ai-message user-message' : 'ai-message assistant-message'} key={index}>
                <span className="ai-message-avatar">{message.role === 'user' ? <UserRound size={16}/> : <Bot size={16}/>}</span>
                <div className="ai-message-body"><span className="ai-message-label">{message.role === 'user' ? 'You' : 'Pathshala AI Tutor'}</span><p>{message.content}</p></div>
              </article>
            ))}
            {loading && <article className="ai-message assistant-message"><span className="ai-message-avatar"><Bot size={16}/></span><div className="ai-message-body"><span className="ai-message-label">Pathshala AI Tutor</span><div className="ai-typing"><i/><i/><i/><span>Thinking through your question…</span></div></div></article>}
            <div ref={endRef}/>
          </div>
        )}
      </div>

      {error && <p className="ai-error" role="alert">{error}</p>}
      <form className="ai-composer" onSubmit={event => void sendMessage(event)}>
        <textarea ref={inputRef} rows={2} value={input} onChange={event => setInput(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void sendMessage(); } }} placeholder="Ask your learning question…" maxLength={8000} disabled={loading}/>
        <button className="primary ai-send" type="submit" disabled={!input.trim() || loading} aria-label="Send message">{loading ? <span className="ai-send-spinner"/> : <Send size={17}/>}</button>
      </form>
      <div className="ai-composer-footer"><span><MessageCircle size={12}/> Enter to send · Shift + Enter for a new line</span><span><Trash2 size={12}/> Chats are kept only in this session</span></div>
    </section>
  );
}
