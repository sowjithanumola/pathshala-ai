import { FormEvent, useEffect, useRef, useState } from 'react';
import { Bot, BookOpen, ChevronRight, Lightbulb, Mic, MicOff, MessageCircle, Plus, Send, Sparkles, UserRound, X, Brain, History } from 'lucide-react';

type Message = { role: 'user' | 'assistant'; content: string; files?: string[] };
type Chat = { id: string; title: string; updatedAt: number; messages: Message[] };
const STORAGE_KEY = 'pathshala-ai-tutor-chats-v1';
const suggestions = [
  { icon: BookOpen, text: 'Explain photosynthesis simply' },
  { icon: Lightbulb, text: 'Help me understand fractions' },
  { icon: Sparkles, text: 'Create a short quiz about space' }
];

function renderAnswer(text: string) {
  return text.split('\n').map((line, index) => {
    const trimmed = line.trim();
    if (!trimmed) return <div className="md-space" key={index}/>;
    const content = trimmed.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
      part.startsWith('**') && part.endsWith('**')
        ? <strong key={i}>{part.slice(2, -2)}</strong>
        : part
    );
    if (/^#{1,3}\s/.test(trimmed)) return <h3 key={index}>{content.slice(1)}</h3>;
    if (/^[-•]\s/.test(trimmed)) return <div className="md-list" key={index}>• {content.slice(1)}</div>;
    if (/^\d+[.)]\s/.test(trimmed)) return <div className="md-list" key={index}>{trimmed.match(/^\d+[.)]/)?.[0]} {content.slice(1)}</div>;
    return <p key={index}>{content}</p>;
  });
}

export default function AITutor({ language }: { language: string }) {
  const [chats, setChats] = useState<Chat[]>([]);
  const [activeId, setActiveId] = useState('');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [thinkMode, setThinkMode] = useState(false);
  const [listening, setListening] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const recognitionRef = useRef<any>(null);

  const activeChat = chats.find(chat => chat.id === activeId);
  const messages = activeChat?.messages || [];

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]') as Chat[];
      if (Array.isArray(saved)) setChats(saved);
    } catch { /* Ignore damaged local chat history. */ }
  }, []);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(chats));
  }, [chats]);
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, loading]);

  function createChat() {
    if (loading) return;
    setActiveId('');
    setInput('');
    setError('');
    setHistoryOpen(false);
    inputRef.current?.focus();
  }

  function chooseChat(chat: Chat) {
    setActiveId(chat.id);
    setError('');
    setHistoryOpen(false);
  }

  async function sendMessage(event?: FormEvent, prompt?: string) {
    event?.preventDefault();
    const text = (prompt ?? input).trim();
    if (!text || loading) return;
    const now = Date.now();
    const userMessage: Message = { role: 'user', content: text };
    const previous = activeChat?.messages || [];
    const nextMessages = [...previous, userMessage];
    const chatId = activeId || `chat-${now}`;
    const nextChat: Chat = { id: chatId, title: text.slice(0, 54), updatedAt: now, messages: nextMessages };
    setChats(current => [nextChat, ...current.filter(chat => chat.id !== chatId)]);
    setActiveId(chatId);
    setInput('');
    setError('');
    setLoading(true);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: nextMessages.slice(-20), : sentAttachments.map(({ name, mimeType, data }) => ({ name, mimeType, data })), thinkMode, language })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error || 'The tutor could not respond. Please try again.');
      if (typeof data.answer !== 'string' || !data.answer.trim()) throw new Error('The tutor returned an empty answer. Please try again.');
      setChats(current => current.map(chat => chat.id === chatId
        ? { ...chat, updatedAt: Date.now(), messages: [...chat.messages, { role: 'assistant', content: data.answer }] }
        : chat));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
      inputRef.current?.focus();
    }
  }

  function toggleMic() {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setError('Voice input is not supported in this browser. Try the latest Chrome or Edge.');
      return;
    }
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = language.toLowerCase().includes('hindi') ? 'hi-IN' : language.toLowerCase().includes('telugu') ? 'te-IN' : 'en-IN';
    recognition.interimResults = true;
    recognition.onresult = (event: any) => {
      const transcript = Array.from(event.results).map((result: any) => result[0].transcript).join('');
      setInput(transcript);
    };
    recognition.onend = () => setListening(false);
    recognition.onerror = () => { setListening(false); setError('Microphone input stopped. Check browser microphone permission.'); };
    recognitionRef.current = recognition;
    recognition.start();
    setListening(true);
    setError('');
  }


  return (
    <section className="ai-tutor">
      <div className="ai-tutor-top">
        <div className="ai-tutor-identity">
          <span className="ai-tutor-mark"><Bot size={21}/></span>
          <div><span className="eyebrow">GEMINI-POWERED LEARNING</span><h1>AI Tutor</h1><p>Your personal study companion · Reply language: {language}</p></div>
        </div>
        <div className="ai-top-actions">
          <button className="secondary ai-history-toggle" onClick={() => setHistoryOpen(value => !value)}><History size={15}/> History</button>
          <button className="secondary ai-new-chat" onClick={createChat} disabled={loading}><Plus size={15}/> New chat</button>
        </div>
      </div>

      <div className="ai-workspace">
        <aside className={`ai-history-panel ${historyOpen ? 'is-open' : ''}`}>
          <div className="ai-history-heading"><strong>Recent chats</strong><button className="ai-icon-button" onClick={() => setHistoryOpen(false)} aria-label="Close history"><X size={15}/></button></div>
          <button className="ai-history-new" onClick={createChat}><Plus size={15}/> Start a new chat</button>
          <div className="ai-history-list">
            {chats.map(chat => <button key={chat.id} className={`ai-history-item ${chat.id === activeId ? 'active' : ''}`} onClick={() => chooseChat(chat)}><MessageCircle size={14}/><span>{chat.title}</span></button>)}
            {chats.length === 0 && <p className="ai-history-empty">Your conversations will appear here.</p>}
          </div>
        </aside>

        <div className="ai-main-chat">
          <div className="ai-chat-window" aria-live="polite">
            {messages.length === 0 ? (
              <div className="ai-empty-state">
                <span className="ai-empty-icon"><Sparkles size={25}/></span>
                <h2>What are we learning today?</h2>
                <p>Ask anything you’re learning. I’ll explain it clearly, one step at a time.</p>
                <div className="ai-suggestions">
                  {suggestions.map(({ icon: Icon, text }) => <button key={text} onClick={() => void sendMessage(undefined, text)} disabled={loading}><Icon size={16}/><span>{text}</span><ChevronRight size={14}/></button>)}
                </div>
              </div>
            ) : (
              <div className="ai-message-list">
                {messages.map((message, index) => (
                  <article className={message.role === 'user' ? 'ai-message user-message' : 'ai-message assistant-message'} key={index}>
                    <span className="ai-message-avatar">{message.role === 'user' ? <UserRound size={16}/> : <Bot size={16}/>}</span>
                    <div className="ai-message-body"><span className="ai-message-label">{message.role === 'user' ? 'You' : 'Pathshala AI Tutor'}</span><div className="ai-rich-answer">{renderAnswer(message.content)}</div></div>
                  </article>
                ))}
                {loading && <article className="ai-message assistant-message"><span className="ai-message-avatar"><Bot size={16}/></span><div className="ai-message-body"><span className="ai-message-label">Pathshala AI Tutor</span><div className="ai-typing"><i/><i/><i/><span>{thinkMode ? 'Thinking through the steps…' : 'Preparing your explanation…'}</span></div></div></article>}
                <div ref={endRef}/>
              </div>
            )}
          </div>

          {error && <p className="ai-error" role="alert">{error}</p>}
          <form className="ai-composer" onSubmit={event => void sendMessage(event)}>
            <textarea ref={inputRef} rows={2} value={input} onChange={event => setInput(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void sendMessage(); } }} placeholder="Message Pathshala AI…" maxLength={8000} disabled={loading}/>
            <div className="ai-composer-tools">
              <div className="ai-tool-left">
                <button type="button" className={`ai-tool-button ${thinkMode ? 'selected' : ''}`} onClick={() => setThinkMode(value => !value)} aria-pressed={thinkMode}><Brain size={16}/><span>Think</span></button>
                <button type="button" className={`ai-tool-button ${listening ? 'listening' : ''}`} onClick={toggleMic} aria-label={listening ? 'Stop voice input' : 'Start voice input'}>{listening ? <MicOff size={17}/> : <Mic size={17}/>}<span>{listening ? 'Listening' : 'Voice'}</span></button>
              </div>
              <button className="primary ai-send" type="submit" disabled={!input.trim() || loading} aria-label="Send message">{loading ? <span className="ai-send-spinner"/> : <Send size={17}/>}</button>
            </div>
          </form>
          <div className="ai-composer-footer"><span><MessageCircle size={12}/> Enter to send · Shift + Enter for a new line</span></div>
        </div>
      </div>
    </section>
  );
}
