import { FormEvent, useEffect, useRef, useState } from 'react';
import { Activity, Bot, BookOpen, ChevronRight, FileText, ImagePlus, Lightbulb, Mic, MicOff, MessageCircle, Plus, Send, Sparkles, Trash2, UserRound, X, Brain, History, Paperclip } from 'lucide-react';

type Attachment = { name: string; mimeType: string; data: string };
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

function readFile(file: File): Promise<Attachment> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      if (comma < 0) return reject(new Error('This file could not be read.'));
      resolve({ name: file.name, mimeType: file.type || 'application/octet-stream', data: result.slice(comma + 1) });
    };
    reader.onerror = () => reject(new Error('Could not read that file.'));
    reader.readAsDataURL(file);
  });
}

export default function AITutor({ language }: { language: string }) {
  const [chats, setChats] = useState<Chat[]>([]);
  const [activeId, setActiveId] = useState('');
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [thinkMode, setThinkMode] = useState(false);
  const [listening, setListening] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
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
    setAttachments([]);
    setError('');
    setHistoryOpen(false);
    inputRef.current?.focus();
  }

  function chooseChat(chat: Chat) {
    setActiveId(chat.id);
    setError('');
    setAttachments([]);
    setHistoryOpen(false);
  }

  async function sendMessage(event?: FormEvent, prompt?: string) {
    event?.preventDefault();
    const text = (prompt ?? input).trim();
    if ((!text && attachments.length === 0) || loading) return;
    const now = Date.now();
    const userMessage: Message = { role: 'user', content: text || 'Please help me understand the attached file.', files: attachments.map(file => file.name) };
    const previous = activeChat?.messages || [];
    const nextMessages = [...previous, userMessage];
    const chatId = activeId || `chat-${now}`;
    const nextChat: Chat = { id: chatId, title: (text || attachments[0]?.name || 'New conversation').slice(0, 54), updatedAt: now, messages: nextMessages };
    setChats(current => [nextChat, ...current.filter(chat => chat.id !== chatId)]);
    setActiveId(chatId);
    setInput('');
    setError('');
    const sentAttachments = attachments;
    setAttachments([]);
    setLoading(true);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: nextMessages.slice(-20), attachments: sentAttachments.map(({ name, mimeType, data }) => ({ name, mimeType, data })), thinkMode, language })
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

  async function addFiles(fileList: FileList | null) {
    if (!fileList) return;
    setError('');
    const allowed = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf', 'text/plain', 'text/markdown', 'text/csv'];
    const selected = Array.from(fileList);
    for (const file of selected) {
      if (!allowed.includes(file.type) && !/\.(txt|md|csv)$/i.test(file.name)) {
        setError(`${file.name}: choose an image, PDF, TXT, Markdown or CSV file.`);
        continue;
      }
      if (file.size > 5 * 1024 * 1024) {
        setError(`${file.name} is larger than 5 MB. Please choose a smaller file.`);
        continue;
      }
      try {
        const attachment = await readFile(file);
        setAttachments(current => [...current, attachment].slice(0, 4));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not read file.');
      }
    }
    if (fileRef.current) fileRef.current.value = '';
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

  const totalQuestions = chats.reduce((sum, chat) => sum + chat.messages.filter(message => message.role === 'user').length, 0);
  const recentActivity = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(); day.setDate(day.getDate() - (6 - index));
    const count = chats.reduce((sum, chat) => sum + chat.messages.filter(message => message.role === 'user' && new Date(chat.updatedAt).toDateString() === day.toDateString()).length, 0);
    return { label: day.toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 2), count };
  });
  const maxActivity = Math.max(1, ...recentActivity.map(day => day.count));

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
          <div className="ai-activity-card"><div className="ai-activity-title"><Activity size={15}/> Learning activity</div><strong>{totalQuestions}</strong><small>questions asked</small><div className="ai-week-chart">{recentActivity.map((day, index) => <div key={index}><span style={{ height: `${Math.max(5, day.count / maxActivity * 48)}px` }}/><small>{day.label}</small></div>)}</div></div>
        </aside>

        <div className="ai-main-chat">
          <div className="ai-chat-window" aria-live="polite">
            {messages.length === 0 ? (
              <div className="ai-empty-state">
                <span className="ai-empty-icon"><Sparkles size={25}/></span>
                <h2>What are we learning today?</h2>
                <p>Ask a question, upload study material, or practise a tricky topic. I’ll explain it one step at a time.</p>
                <div className="ai-suggestions">
                  {suggestions.map(({ icon: Icon, text }) => <button key={text} onClick={() => void sendMessage(undefined, text)} disabled={loading}><Icon size={16}/><span>{text}</span><ChevronRight size={14}/></button>)}
                </div>
              </div>
            ) : (
              <div className="ai-message-list">
                {messages.map((message, index) => (
                  <article className={message.role === 'user' ? 'ai-message user-message' : 'ai-message assistant-message'} key={index}>
                    <span className="ai-message-avatar">{message.role === 'user' ? <UserRound size={16}/> : <Bot size={16}/>}</span>
                    <div className="ai-message-body"><span className="ai-message-label">{message.role === 'user' ? 'You' : 'Pathshala AI Tutor'}</span>{message.files?.map(file => <div className="ai-file-chip" key={file}><FileText size={13}/>{file}</div>)}<div className="ai-rich-answer">{renderAnswer(message.content)}</div></div>
                  </article>
                ))}
                {loading && <article className="ai-message assistant-message"><span className="ai-message-avatar"><Bot size={16}/></span><div className="ai-message-body"><span className="ai-message-label">Pathshala AI Tutor</span><div className="ai-typing"><i/><i/><i/><span>{thinkMode ? 'Thinking through the steps…' : 'Preparing your explanation…'}</span></div></div></article>}
                <div ref={endRef}/>
              </div>
            )}
          </div>

          {error && <p className="ai-error" role="alert">{error}</p>}
          <form className="ai-composer" onSubmit={event => void sendMessage(event)}>
            {attachments.length > 0 && <div className="ai-attachment-strip">{attachments.map((file, index) => <span key={index}><Paperclip size={12}/>{file.name}<button type="button" onClick={() => setAttachments(current => current.filter((_, i) => i !== index))} aria-label={`Remove ${file.name}`}><X size={12}/></button></span>)}</div>}
            <textarea ref={inputRef} rows={2} value={input} onChange={event => setInput(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void sendMessage(); } }} placeholder="Message Pathshala AI…" maxLength={8000} disabled={loading}/>
            <div className="ai-composer-tools">
              <div className="ai-tool-left">
                <input ref={fileRef} type="file" hidden multiple accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,.txt,.md,.csv" onChange={event => void addFiles(event.target.files)}/>
                <button type="button" className="ai-tool-button" onClick={() => fileRef.current?.click()} disabled={loading || attachments.length >= 4} aria-label="Attach files"><ImagePlus size={17}/><span>Attach</span></button>
                <button type="button" className={`ai-tool-button ${thinkMode ? 'selected' : ''}`} onClick={() => setThinkMode(value => !value)} aria-pressed={thinkMode}><Brain size={16}/><span>Think</span></button>
                <button type="button" className={`ai-tool-button ${listening ? 'listening' : ''}`} onClick={toggleMic} aria-label={listening ? 'Stop voice input' : 'Start voice input'}>{listening ? <MicOff size={17}/> : <Mic size={17}/>}<span>{listening ? 'Listening' : 'Voice'}</span></button>
              </div>
              <button className="primary ai-send" type="submit" disabled={(!input.trim() && attachments.length === 0) || loading} aria-label="Send message">{loading ? <span className="ai-send-spinner"/> : <Send size={17}/>}</button>
            </div>
          </form>
          <div className="ai-composer-footer"><span><MessageCircle size={12}/> Enter to send · Shift + Enter for a new line</span><span>Files up to 5 MB · Max 4 per message</span></div>
        </div>
      </div>
    </section>
  );
}
