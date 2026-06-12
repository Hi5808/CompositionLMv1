'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface Source {
  name: string;
  page: string | number;
}

interface Message {
  id: string;
  role: string;
  content: string;
  sources: Source[];
  created_at: string;
  streaming?: boolean;
}

interface ChatPanelProps {
  notebookId: string;
  initialMessages?: Message[];
}

function SourceChip({ src }: { src: Source }) {
  return (
    <span
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-white/10 hover:bg-white/20 cursor-default transition-colors border border-white/10"
      title={`${src.name}${typeof src.page === 'number' ? `, page ${src.page}` : ''}`}
    >
      <span className="opacity-60">📎</span>
      <span className="truncate max-w-[140px]">{src.name}</span>
      {typeof src.page === 'number' && (
        <span className="opacity-50 shrink-0">p.{src.page}</span>
      )}
    </span>
  );
}

const markdownComponents = {
  // Code blocks
  code({ node, className, children, ...props }: any) {
    const isBlock = className?.startsWith('language-');
    return isBlock ? (
      <pre className="my-2 rounded-lg bg-[#12121e] border border-[#3a3a5e] overflow-x-auto">
        <code className={`block p-4 text-xs text-green-300 font-mono leading-relaxed ${className ?? ''}`}>
          {children}
        </code>
      </pre>
    ) : (
      <code className="px-1.5 py-0.5 rounded bg-[#12121e] border border-[#3a3a5e] text-xs text-green-300 font-mono">
        {children}
      </code>
    );
  },
  // Headings
  h1: ({ children }: any) => <h1 className="text-lg font-bold text-white mt-4 mb-2 border-b border-[#3a3a5e] pb-1">{children}</h1>,
  h2: ({ children }: any) => <h2 className="text-base font-semibold text-white mt-3 mb-1.5">{children}</h2>,
  h3: ({ children }: any) => <h3 className="text-sm font-semibold text-gray-200 mt-2 mb-1">{children}</h3>,
  // Lists
  ul: ({ children }: any) => <ul className="my-1.5 space-y-0.5 list-none pl-0">{children}</ul>,
  ol: ({ children }: any) => <ol className="my-1.5 space-y-0.5 list-decimal pl-5 text-gray-200">{children}</ol>,
  li: ({ children }: any) => (
    <li className="flex items-start gap-2 text-gray-200">
      <span className="mt-1.5 w-1 h-1 rounded-full bg-blue-400 shrink-0" />
      <span>{children}</span>
    </li>
  ),
  // Paragraphs
  p: ({ children }: any) => <p className="my-1.5 leading-relaxed text-gray-100">{children}</p>,
  // Block quote
  blockquote: ({ children }: any) => (
    <blockquote className="border-l-2 border-blue-500 pl-3 my-2 text-gray-400 italic">{children}</blockquote>
  ),
  // Links
  a: ({ href, children }: any) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:text-blue-300 underline underline-offset-2">
      {children}
    </a>
  ),
  // Table
  table: ({ children }: any) => (
    <div className="overflow-x-auto my-2">
      <table className="text-xs border-collapse w-full">{children}</table>
    </div>
  ),
  th: ({ children }: any) => <th className="border border-[#3a3a5e] px-3 py-1.5 text-left text-gray-300 bg-[#1e1e2e]">{children}</th>,
  td: ({ children }: any) => <td className="border border-[#3a3a5e] px-3 py-1.5 text-gray-400">{children}</td>,
  // Horizontal rule
  hr: () => <hr className="my-3 border-[#3a3a5e]" />,
  // Strong / em
  strong: ({ children }: any) => <strong className="font-semibold text-white">{children}</strong>,
  em: ({ children }: any) => <em className="italic text-gray-300">{children}</em>,
};

export default function ChatPanel({ notebookId, initialMessages = [] }: ChatPanelProps) {
  const [messages, setMessages] = useState<Message[]>(initialMessages);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setMessages(initialMessages);
  }, [initialMessages]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const copyToClipboard = (text: string) => navigator.clipboard.writeText(text);

  const handleSend = useCallback(async () => {
    if (!input.trim() || isStreaming) return;

    const userMessage: Message = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: input.trim(),
      sources: [],
      created_at: new Date().toISOString(),
    };
    const aiId = `ai-${Date.now()}`;
    const aiMessage: Message = {
      id: aiId,
      role: 'assistant',
      content: '',
      sources: [],
      created_at: new Date().toISOString(),
      streaming: true,
    };

    setMessages(prev => [...prev, userMessage, aiMessage]);
    setInput('');
    setIsStreaming(true);
    setError(null);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch(`/api/notebooks/${notebookId}/chat/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notebook_id: notebookId, message: userMessage.content, temperature: 0.85 }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        let msg = 'Failed to get response';
        try { const d = await res.json(); msg = d.detail || msg; } catch {}
        throw new Error(msg);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const raw = line.slice(6).trim();
          if (raw === '[DONE]') break;

          try {
            const evt = JSON.parse(raw);
            if (evt.token !== undefined) {
              setMessages(prev => prev.map(m =>
                m.id === aiId ? { ...m, content: m.content + evt.token } : m
              ));
            }
            if (evt.sources) {
              setMessages(prev => prev.map(m =>
                m.id === aiId ? { ...m, sources: evt.sources } : m
              ));
            }
            if (evt.error) throw new Error(evt.error);
          } catch (parseErr: any) {
            if (parseErr.message && !parseErr.message.includes('JSON')) throw parseErr;
          }
        }
      }
    } catch (err: any) {
      if (err.name === 'AbortError') return;
      setError(err.message || 'Failed to send message');
      setMessages(prev => prev.map(m =>
        m.id === aiId ? { ...m, content: `_Error: ${err.message}_`, streaming: false } : m
      ));
    } finally {
      setMessages(prev => prev.map(m =>
        m.id === aiId ? { ...m, streaming: false } : m
      ));
      setIsStreaming(false);
      abortRef.current = null;
    }
  }, [input, isStreaming, notebookId]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleStop = () => {
    abortRef.current?.abort();
  };

  return (
    <div className="flex flex-col h-full bg-[#12121e]">

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-6 space-y-6">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-center text-gray-500">
            <span className="text-6xl mb-4 opacity-40">💬</span>
            <h3 className="text-base font-medium text-gray-400 mb-2">Ask about your sources</h3>
            <p className="text-sm text-gray-600">The model will search your documents and cite what it finds.</p>
          </div>
        )}

        {messages.map((msg) => (
          <div key={msg.id} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>

            {/* Role label */}
            <span className="text-xs text-gray-600 mb-1 px-1">
              {msg.role === 'user' ? 'You' : 'Assistant'}
            </span>

            {/* Bubble */}
            <div
              className={`relative max-w-[82%] rounded-2xl px-4 py-3 ${
                msg.role === 'user'
                  ? 'bg-blue-600 text-white rounded-br-sm'
                  : msg.role === 'system'
                  ? 'bg-red-900/40 text-red-300 border border-red-800/50 text-sm'
                  : 'bg-[#1e1e2e] border border-[#2a2a3e] text-gray-100 rounded-bl-sm w-full max-w-none'
              }`}
            >
              {msg.role === 'assistant' ? (
                <div className="text-sm prose-sm max-w-none">
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={markdownComponents}
                  >
                    {msg.content || ' '}
                  </ReactMarkdown>
                  {msg.streaming && (
                    <span className="inline-block w-2 h-4 bg-blue-400 ml-0.5 rounded-sm animate-pulse align-text-bottom" />
                  )}
                </div>
              ) : (
                <p className="text-sm whitespace-pre-wrap leading-relaxed">{msg.content}</p>
              )}

              {/* Sources */}
              {msg.sources && msg.sources.length > 0 && (
                <div className="mt-3 pt-2.5 border-t border-white/10 flex flex-wrap gap-1.5">
                  {msg.sources.map((src, i) => <SourceChip key={i} src={src} />)}
                </div>
              )}

              {/* Copy button for assistant */}
              {msg.role === 'assistant' && !msg.streaming && msg.content && (
                <button
                  onClick={() => copyToClipboard(msg.content)}
                  className="mt-2 text-xs text-gray-600 hover:text-gray-400 transition-colors"
                  title="Copy"
                >
                  Copy
                </button>
              )}
            </div>
          </div>
        ))}

        <div ref={messagesEndRef} />
      </div>

      {/* Error */}
      {error && (
        <div className="mx-4 mb-2 px-3 py-2 bg-red-900/30 border border-red-800/50 rounded-lg text-red-300 text-sm flex items-center justify-between">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="ml-2 opacity-60 hover:opacity-100 text-lg leading-none">×</button>
        </div>
      )}

      {/* Input */}
      <div className="px-4 pb-4 pt-2 border-t border-[#2a2a3e]">
        <div className="flex gap-2 items-end">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask about your documents…"
            rows={2}
            className="flex-1 px-4 py-2.5 bg-[#1e1e2e] border border-[#2a2a3e] rounded-xl text-white placeholder-gray-600 focus:outline-none focus:border-blue-500/60 resize-none text-sm leading-relaxed transition-colors"
          />
          {isStreaming ? (
            <button
              onClick={handleStop}
              className="px-4 py-2.5 bg-red-700 hover:bg-red-600 text-white rounded-xl text-sm transition-colors shrink-0"
            >
              Stop
            </button>
          ) : (
            <button
              onClick={handleSend}
              disabled={!input.trim()}
              className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:bg-[#2a2a3e] disabled:text-gray-600 disabled:cursor-not-allowed text-white rounded-xl text-sm transition-colors shrink-0"
            >
              Send
            </button>
          )}
        </div>
        <p className="text-xs text-gray-700 mt-1.5 pl-1">Enter to send · Shift+Enter for new line</p>
      </div>
    </div>
  );
}
