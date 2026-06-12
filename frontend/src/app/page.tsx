'use client';

import { useState, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import Sidebar from '../components/Sidebar';
import ChatPanel from '../components/ChatPanel';
import SourceViewer from '../components/SourceViewer';
import UploadPanel from '../components/UploadPanel';

// Dynamic import keeps ReactFlow off the SSR path (it uses browser-only APIs)
const MindMapPanel = dynamic(() => import('../components/MindMapPanel'), { ssr: false });

interface Notebook {
  id: string;
  name: string;
  description: string;
  created_at: string;
  updated_at: string;
}

interface Source {
  id: string;
  name: string;
  doc_type: string;
  status: string;
  chunk_count: number;
  created_at: string;
  text?: string;
  transcript?: string;
}

interface ChatMessage {
  id: string;
  role: string;
  content: string;
  sources: any[];
  created_at: string;
}

interface SourceChunk {
  id: string;
  text: string;
  metadata: Record<string, any>;
}

export default function Home() {
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [sources, setSources] = useState<Source[]>([]);
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [activeNotebook, setActiveNotebook] = useState<string | null>(null);
  const [activeSource, setActiveSource] = useState<string | null>(null);
  const [lmConnected, setLmConnected] = useState(false);
  const [lmConfig, setLmConfig] = useState<any>(null);
  const [sourceChunks, setSourceChunks] = useState<SourceChunk[]>([]);
  const [activeSourceDetail, setActiveSourceDetail] = useState<Source | null>(null);
  const [showUploadPanel, setShowUploadPanel] = useState(false);
  const [viewMode, setViewMode] = useState<'chat' | 'source' | 'mindmap'>('chat');
  const [showSources, setShowSources] = useState(true);
  const [availableModels, setAvailableModels] = useState<{id: string; name: string}[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>('');

  // Fetch notebooks
  const fetchNotebooks = useCallback(async () => {
    try {
      const res = await fetch('/api/notebooks');
      if (res.ok) {
        const data = await res.json();
        setNotebooks(data);
      }
    } catch (err) {
      console.error('Failed to fetch notebooks:', err);
    }
  }, []);

  // Fetch sources for active notebook
  const fetchSources = useCallback(async (notebookId: string) => {
    try {
      const res = await fetch(`/api/notebooks/${notebookId}/sources`);
      if (res.ok) {
        const data = await res.json();
        setSources(data);
      }
    } catch (err) {
      console.error('Failed to fetch sources:', err);
    }
  }, []);

  // Fetch chat history
  const fetchChatHistory = useCallback(async (notebookId: string) => {
    try {
      const res = await fetch(`/api/notebooks/${notebookId}/chat/history`);
      if (res.ok) {
        const data = await res.json();
        setChatHistory(data.messages);
      }
    } catch (err) {
      console.error('Failed to fetch chat history:', err);
    }
  }, []);

  // Fetch source chunks
  const fetchSourceChunks = useCallback(async (notebookId: string, sourceId: string) => {
    try {
      const res = await fetch(`/api/sources/${sourceId}/chunks?notebook_id=${notebookId}`);
      if (res.ok) {
        const data = await res.json();
        setSourceChunks(data.chunks);
      }
    } catch (err) {
      console.error('Failed to fetch source chunks:', err);
    }
  }, []);

  // Check LM Studio connection
  const checkLMConnection = useCallback(async () => {
    try {
      const [configRes, healthRes] = await Promise.all([
        fetch('/api/config'),
        fetch('/api/health'),
      ]);

      if (healthRes.ok) {
        setLmConnected(true);
      }

      if (configRes.ok) {
        const config = await configRes.json();
        setLmConfig(config);
        setLmConnected(config.lm_studio.connected);
      }
    } catch (err) {
      setLmConnected(false);
    }
  }, []);

  const [isLoadingModel, setIsLoadingModel] = useState(false);

  // Handle model change — unloads current model then loads the selected one
  const handleModelChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newModel = e.target.value;
    if (!newModel) return; // placeholder selected, do nothing
    setSelectedModel(newModel);
    setIsLoadingModel(true);
    try {
      await fetch(`/api/v1/models/load?model_id=${encodeURIComponent(newModel)}`, {
        method: 'POST',
      });
      await checkLMConnection();
    } catch (err) {
      console.error('Failed to load model:', err);
    } finally {
      setIsLoadingModel(false);
    }
  };

  // Load available models
  const loadModels = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/models');
      if (res.ok) {
        const data = await res.json();
        setAvailableModels(data.data || []);
      }
    } catch (err) {
      console.error('Failed to load models:', err);
    }
  }, []);

  // Create notebook
  const handleCreateNotebook = async (name: string) => {
    try {
      const res = await fetch('/api/notebooks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, description: '' }),
      });
      if (res.ok) {
        const data = await res.json();
        await fetchNotebooks();
        setActiveNotebook(data.id);
        await Promise.all([fetchSources(data.id), fetchChatHistory(data.id)]);
      }
    } catch (err) {
      console.error('Failed to create notebook:', err);
    }
  };

  const handleDeleteNotebook = async (id: string) => {
    if (!confirm('Delete this notebook and all its data?')) return;
    try {
      const res = await fetch(`/api/notebooks/${id}`, { method: 'DELETE' });
      if (res.ok) {
        if (activeNotebook === id) {
          setActiveNotebook(null);
          setActiveSource(null);
          setSources([]);
          setChatHistory([]);
          setViewMode('chat');
        }
        await fetchNotebooks();
      }
    } catch (err) {
      console.error('Failed to delete notebook:', err);
    }
  };

  // Select notebook
  const handleSelectNotebook = async (id: string) => {
    setActiveNotebook(id);
    setActiveSource(null);
    setActiveSourceDetail(null);
    setSources([]);
    setChatHistory([]);
    setViewMode('chat');
    await Promise.all([
      fetchSources(id),
      fetchChatHistory(id),
    ]);
  };

  // Select source
  const handleSelectSource = async (id: string) => {
    setActiveSource(id);
    setActiveSourceDetail(null);
    setViewMode('source');
    if (activeNotebook) {
      await Promise.all([
        fetchSourceChunks(activeNotebook, id),
        fetch(`/api/sources/${id}`)
          .then((r) => r.ok ? r.json() : null)
          .then((data) => data && setActiveSourceDetail(data)),
      ]);
    }
  };

  // Refresh sources after upload
  const handleUploadComplete = async () => {
    if (activeNotebook) {
      await fetchSources(activeNotebook);
    }
  };

  // Delete source
  const handleDeleteSource = async (notebookId: string, sourceId: string) => {
    if (!confirm('Delete this source?')) return;
    try {
      const res = await fetch(`/api/sources/${sourceId}?notebook_id=${notebookId}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        await fetchSources(notebookId);
      }
    } catch (err) {
      console.error('Failed to delete source:', err);
    }
  };

  // Chat session actions
  const handleDeleteChatHistory = async (notebookId: string) => {
    if (!confirm('Clear all chat history for this notebook?')) return;
    try {
      const res = await fetch(`/api/notebooks/${notebookId}/chat/history`, { method: 'DELETE' });
      if (res.ok) setChatHistory([]);
    } catch (err) {
      console.error('Failed to delete chat history:', err);
    }
  };

  const handleCopyChatHistory = (_notebookId: string) => {
    if (!chatHistory.length) return;
    const text = chatHistory
      .map((m) => `${m.role === 'user' ? 'You' : 'AI'}: ${m.content}`)
      .join('\n\n');
    navigator.clipboard.writeText(text);
  };

  const handleExportChatHistory = (notebookId: string) => {
    const notebook = notebooks.find((n) => n.id === notebookId);
    const payload = {
      notebook: notebook?.name,
      exported_at: new Date().toISOString(),
      messages: chatHistory,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${notebook?.name || 'chat'}-history.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Initial data load
  useEffect(() => {
    checkLMConnection();
    fetchNotebooks();
    loadModels();
  }, [checkLMConnection, fetchNotebooks, loadModels]);

  // Sync selected model when config loads — only if a model is already active
  useEffect(() => {
    if (lmConfig?.lm_studio?.model) {
      setSelectedModel(lmConfig.lm_studio.model);
    } else {
      setSelectedModel('');
    }
  }, [lmConfig]);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#12121e]">
      {/* Sidebar */}
      <Sidebar
        notebooks={notebooks}
        sources={sources}
        activeNotebook={activeNotebook}
        activeSource={activeSource}
        onSelectNotebook={handleSelectNotebook}
        onCreateNotebook={handleCreateNotebook}
        onDeleteNotebook={handleDeleteNotebook}
        onDeleteSource={handleDeleteSource}
        onSelectSource={handleSelectSource}
        isLMConnected={lmConnected}
        showSources={showSources}
        onToggleSources={() => setShowSources(!showSources)}
        onDeleteChatHistory={handleDeleteChatHistory}
        onCopyChatHistory={handleCopyChatHistory}
        onExportChatHistory={handleExportChatHistory}
        chatMessageCount={chatHistory.length}
      />

      {/* Main Content */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Top Bar */}
        <div className="flex items-center justify-between px-4 py-2 border-b border-[#2a2a3e] bg-[#1e1e2e]">
          <div className="flex items-center gap-3">
            {activeNotebook && (
              <>
                <h2 className="text-sm font-medium text-white truncate max-w-[200px]">
                  {notebooks.find((n) => n.id === activeNotebook)?.name || 'Notebook'}
                </h2>
                <span className="text-xs text-gray-500">
                  {sources.filter((s) => s.status === 'completed').length}/{sources.length} sources ready
                </span>
              </>
            )}
            {!activeNotebook && (
              <h2 className="text-sm text-gray-400">
                Select or create a notebook to get started
              </h2>
            )}
          </div>
          <div className="flex items-center gap-2">
            {activeNotebook && (
              <>
                {/* View tabs */}
                <div className="flex items-center gap-1 mr-1">
                  <button
                    onClick={() => setViewMode('chat')}
                    className={`px-3 py-1 text-xs rounded transition-colors ${
                      viewMode === 'chat'
                        ? 'bg-blue-600 text-white'
                        : 'text-gray-400 hover:text-white hover:bg-[#2a2a3e]'
                    }`}
                  >
                    💬 Chat
                  </button>
                  <button
                    onClick={() => setViewMode('mindmap')}
                    className={`px-3 py-1 text-xs rounded transition-colors ${
                      viewMode === 'mindmap'
                        ? 'bg-blue-600 text-white'
                        : 'text-gray-400 hover:text-white hover:bg-[#2a2a3e]'
                    }`}
                  >
                    🗺️ Mind Map
                  </button>
                </div>
                <button
                  onClick={() => setShowUploadPanel(!showUploadPanel)}
                  className="px-3 py-1.5 text-xs bg-blue-600 hover:bg-blue-700 text-white rounded transition-colors"
                >
                  + Add Sources
                </button>
              </>
            )}
          </div>
        </div>

        {/* Content Area */}
        <div className="flex flex-1 overflow-hidden">
          {!activeNotebook ? (
            /* Welcome Screen */
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
              <div className="max-w-md">
                <span className="text-7xl block mb-6">📓</span>
                <h1 className="text-2xl font-bold text-white mb-3">
                  Welcome to CompositionLM
                </h1>
                <p className="text-gray-400 mb-6">
                  Your completely local AI assistant. Upload documents, ask questions, and get source-grounded answers — all running on your machine.
                </p>
                <div className="space-y-3">
                  <button
                    onClick={() => handleCreateNotebook('My First Notebook')}
                    className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium transition-colors"
                  >
                    Create Your First Notebook
                  </button>
                  <div className="flex items-center justify-center gap-4 mt-6 text-xs text-gray-500">
                    <span className="flex items-center gap-1">
                      <span className={lmConnected ? 'text-green-400' : 'text-red-400'}>●</span>
                      LM Studio: {lmConnected ? 'Connected' : 'Offline'}
                    </span>
                    <span>•</span>
                    <span>100% Local</span>
                    <span>•</span>
                    <span>No Cloud</span>
                  </div>
                </div>

                {/* Features Grid */}
                <div className="grid grid-cols-3 gap-4 mt-10">
                  <div className="p-4 bg-[#1e1e2e] rounded-lg border border-[#2a2a3e]">
                    <span className="text-2xl block mb-2">📄</span>
                    <h3 className="text-sm font-medium text-white">Upload</h3>
                    <p className="text-xs text-gray-500 mt-1">PDF, TXT, MD, Audio</p>
                  </div>
                  <div className="p-4 bg-[#1e1e2e] rounded-lg border border-[#2a2a3e]">
                    <span className="text-2xl block mb-2">🔍</span>
                    <h3 className="text-sm font-medium text-white">Search</h3>
                    <p className="text-xs text-gray-500 mt-1">Semantic vector search</p>
                  </div>
                  <div className="p-4 bg-[#1e1e2e] rounded-lg border border-[#2a2a3e]">
                    <span className="text-2xl block mb-2">💬</span>
                    <h3 className="text-sm font-medium text-white">Chat</h3>
                    <p className="text-xs text-gray-500 mt-1">Source-grounded AI</p>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* Active Notebook View */
            <>
              {/* Chat / Source / Mind Map view */}
              <div className="flex-1 overflow-hidden">
                {viewMode === 'chat' && (
                  <ChatPanel
                    key={activeNotebook}
                    notebookId={activeNotebook}
                    initialMessages={chatHistory}
                  />
                )}
                {viewMode === 'source' && activeSource && (
                  <SourceViewer
                    source={activeSourceDetail || sources.find((s) => s.id === activeSource) || null}
                    chunks={sourceChunks}
                    isLoading={!activeSourceDetail}
                    onClose={() => setViewMode('chat')}
                  />
                )}
                {viewMode === 'mindmap' && (
                  <MindMapPanel
                    notebookId={activeNotebook}
                    notebookName={notebooks.find((n) => n.id === activeNotebook)?.name ?? ''}
                    sources={sources}
                  />
                )}
              </div>

              {/* Upload Panel (toggleable) */}
              {showUploadPanel && activeNotebook && (
                <div className="w-72 border-l border-[#2a2a3e] bg-[#1e1e2e] overflow-y-auto">
                  <UploadPanel
                    notebookId={activeNotebook}
                    onUploadComplete={handleUploadComplete}
                  />
                </div>
              )}
            </>
          )}
        </div>

        {/* Bottom Status Bar */}
        <div className="flex items-center justify-between px-4 py-1.5 border-t border-[#2a2a3e] bg-[#1e1e2e] text-xs">
          <div className="flex items-center gap-3 text-gray-400">
            <span className="flex items-center gap-1">
              <span className={`status-dot ${lmConnected ? 'online' : 'offline'}`} />
              {lmConnected ? 'LM Studio' : 'LM Offline'}
            </span>
            {lmConfig && (
              <>
                <span>•</span>
                {isLoadingModel ? (
                  <span className="text-xs text-yellow-400 animate-pulse">Loading model…</span>
                ) : !selectedModel && (
                  <span className="text-xs text-orange-400 font-medium">⚠ Select a model to begin</span>
                )}
                <select
                  value={selectedModel}
                  onChange={handleModelChange}
                  disabled={isLoadingModel}
                  className="bg-[#1e1e2e] border border-[#2a2a3e] rounded px-2 py-0.5 text-gray-300 focus:outline-none focus:border-blue-500 text-xs disabled:opacity-50 disabled:cursor-wait"
                >
                  <option value="">— select a model to load —</option>
                  {availableModels.map((model) => (
                    <option key={model.id} value={model.id}>
                      {model.name || model.id}
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>
          <div className="text-gray-500">
            CompositionLM v1.0
          </div>
        </div>
      </div>
    </div>
  );
}