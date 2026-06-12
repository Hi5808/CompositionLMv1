'use client';

import { useState } from 'react';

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
}

interface SidebarProps {
  notebooks: Notebook[];
  sources: Source[];
  activeNotebook: string | null;
  activeSource: string | null;
  onSelectNotebook: (id: string) => void;
  onCreateNotebook: (name: string) => void;
  onDeleteNotebook: (id: string) => void;
  onDeleteSource: (notebookId: string, sourceId: string) => void;
  onSelectSource: (id: string) => void;
  isLMConnected: boolean;
  showSources: boolean;
  onToggleSources: () => void;
  onDeleteChatHistory: (notebookId: string) => void;
  onCopyChatHistory: (notebookId: string) => void;
  onExportChatHistory: (notebookId: string) => void;
  chatMessageCount: number;
}

export default function Sidebar({
  notebooks,
  sources,
  activeNotebook,
  activeSource,
  onSelectNotebook,
  onCreateNotebook,
  onDeleteNotebook,
  onDeleteSource,
  onSelectSource,
  isLMConnected,
  showSources,
  onToggleSources,
  onDeleteChatHistory,
  onCopyChatHistory,
  onExportChatHistory,
  chatMessageCount,
}: SidebarProps) {
  const [showNewNotebook, setShowNewNotebook] = useState(false);
  const [newNotebookName, setNewNotebookName] = useState('');

  const handleCreate = () => {
    if (newNotebookName.trim()) {
      onCreateNotebook(newNotebookName.trim());
      setNewNotebookName('');
      setShowNewNotebook(false);
    }
  };

  const getDocIcon = (type: string) => {
    switch (type) {
      case 'pdf': return '📄';
      case 'txt':
      case 'md': return '📝';
      case 'csv':
      case 'json': return '📊';
      case 'url': return '🌐';
      case 'mp3':
      case 'wav':
      case 'ogg':
      case 'flac': return '🎵';
      default: return '📎';
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'completed': return 'text-green-400';
      case 'processing': return 'text-yellow-400';
      case 'error': return 'text-red-400';
      default: return 'text-gray-400';
    }
  };

  return (
    <div className="w-64 min-w-[256px] h-full bg-[#1e1e2e] border-r border-[#2a2a3e] flex flex-col">
      {/* Header */}
      <div className="p-4 border-b border-[#2a2a3e]">
        <div className="flex items-center gap-2 mb-1">
          <span className="text-xl">📓</span>
          <h1 className="text-lg font-bold text-white">CompositionLM</h1>
        </div>
        <p className="text-xs text-gray-400">Local AI Assistant</p>
        {/* LM Status */}
        <div className="flex items-center gap-2 mt-3 text-xs">
          <span className={`status-dot ${isLMConnected ? 'online' : 'offline'}`} />
          <span className={isLMConnected ? 'text-green-400' : 'text-red-400'}>
            {isLMConnected ? 'LM Studio Connected' : 'LM Studio Offline'}
          </span>
        </div>
      </div>

      {/* Notebooks Section */}
      <div className="flex-1 overflow-y-auto">
        {/* Notebooks */}
        <div className="p-3">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
              Notebooks
            </h2>
            <button
              onClick={() => setShowNewNotebook(true)}
              className="text-gray-400 hover:text-white transition-colors"
              title="New Notebook"
            >
              +
            </button>
          </div>

          {showNewNotebook && (
            <div className="mb-2 fade-in">
              <input
                type="text"
                value={newNotebookName}
                onChange={(e) => setNewNotebookName(e.target.value)}
                placeholder="Notebook name..."
                className="w-full px-2 py-1 text-sm bg-[#2a2a3e] border border-[#3a3a5e] rounded text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
                onKeyDown={(e) => e.key === 'Enter' && handleCreate()}
                autoFocus
              />
              <div className="flex gap-1 mt-1">
                <button
                  onClick={handleCreate}
                  className="px-2 py-0.5 text-xs bg-blue-600 hover:bg-blue-700 rounded text-white"
                >
                  Create
                </button>
                <button
                  onClick={() => setShowNewNotebook(false)}
                  className="px-2 py-0.5 text-xs bg-gray-600 hover:bg-gray-700 rounded text-white"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          <div className="space-y-0.5">
            {notebooks.length === 0 && !showNewNotebook && (
              <p className="text-xs text-gray-500 italic py-2">No notebooks yet</p>
            )}
            {notebooks.map((nb) => (
              <div
                key={nb.id}
                className={`group flex items-center gap-2 px-2 py-1.5 rounded cursor-pointer transition-colors ${
                  activeNotebook === nb.id
                    ? 'bg-[#3a3a5e] text-white'
                    : 'text-gray-300 hover:bg-[#2a2a3e] hover:text-white'
                }`}
                onClick={() => onSelectNotebook(nb.id)}
              >
                <span className="text-sm">📓</span>
                <span className="flex-1 text-sm truncate">{nb.name}</span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteNotebook(nb.id);
                  }}
                  className="text-gray-600 hover:text-red-400 transition-colors text-sm leading-none ml-auto pl-1 flex-shrink-0"
                  title="Delete notebook"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Chat Session Section */}
        {activeNotebook && (
          <div className="p-3 border-t border-[#2a2a3e]">
            <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
              Chat Session
            </h2>
            <div className="flex items-center gap-2 px-2 py-1.5 rounded bg-[#2a2a3e]">
              <span className="text-sm">💬</span>
              <span className="flex-1 text-sm text-gray-300 truncate">
                {chatMessageCount > 0 ? `${chatMessageCount} message${chatMessageCount !== 1 ? 's' : ''}` : 'No messages yet'}
              </span>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => onCopyChatHistory(activeNotebook)}
                  className="p-1 text-gray-500 hover:text-blue-400 transition-colors"
                  title="Copy chat to clipboard"
                >
                  📋
                </button>
                <button
                  onClick={() => onExportChatHistory(activeNotebook)}
                  className="p-1 text-gray-500 hover:text-green-400 transition-colors"
                  title="Export chat as JSON"
                >
                  💾
                </button>
                <button
                  onClick={() => onDeleteChatHistory(activeNotebook)}
                  className="p-1 text-gray-500 hover:text-red-400 transition-colors"
                  title="Delete chat history"
                >
                  🗑️
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Sources Section */}
        {activeNotebook && (
          <div className="p-3 border-t border-[#2a2a3e]">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
                Sources
              </h2>
              <button
                onClick={onToggleSources}
                className="text-gray-400 hover:text-white transition-colors text-xs"
                title={showSources ? "Hide sources" : "Show sources"}
              >
                {showSources ? '▼' : '▶'}
              </button>
            </div>
            
            {showSources && (
              <div className="space-y-0.5">
                {sources.length === 0 && (
                  <p className="text-xs text-gray-500 italic py-2">No sources added</p>
                )}
                {sources.map((src) => (
                  <div
                    key={src.id}
                    className={`group flex items-center gap-2 px-2 py-1.5 rounded cursor-pointer transition-colors ${
                      activeSource === src.id
                        ? 'bg-[#3a3a5e] text-white'
                        : 'text-gray-300 hover:bg-[#2a2a3e] hover:text-white'
                    }`}
                    onClick={() => onSelectSource(src.id)}
                  >
                    <span className="text-sm">{getDocIcon(src.doc_type)}</span>
                    <span className="flex-1 text-sm truncate">{src.name}</span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteSource(activeNotebook, src.id);
                      }}
                      className="text-gray-600 hover:text-red-400 transition-colors text-sm leading-none pl-1 flex-shrink-0"
                      title="Delete source"
                    >
                      ×
                    </button>
                    <span className={`text-xs ${getStatusColor(src.status)}`}>
                      {src.status === 'completed' ? '✓' : src.status === 'processing' ? '⋯' : '✗'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="p-3 border-t border-[#2a2a3e] text-xs text-gray-500 text-center">
        <p>CompositionLM v1.0</p>
        <p>100% Local • No Cloud • Private</p>
      </div>
    </div>
  );
}