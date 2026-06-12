'use client';

import { useState, useEffect } from 'react';

interface Source {
  id: string;
  name: string;
  doc_type: string;
  status: string;
  chunk_count: number;
  text?: string;
  transcript?: string;
}

interface SourceViewerProps {
  source: Source | null;
  chunks: SourceChunk[];
  isLoading: boolean;
  onClose: () => void;
}

interface SourceChunk {
  id: string;
  text: string;
  metadata: Record<string, any>;
}

export default function SourceViewer({ source, chunks, isLoading, onClose }: SourceViewerProps) {
  const [activeTab, setActiveTab] = useState<'preview' | 'chunks'>('preview');

  if (!source) return null;

  const getDocIcon = (type: string) => {
    switch (type) {
      case 'pdf': return '📄';
      case 'txt': case 'md': return '📝';
      case 'csv': case 'json': return '📊';
      case 'url': return '🌐';
      case 'mp3': case 'wav': case 'ogg': return '🎵';
      default: return '📎';
    }
  };

  const getStatusBadge = (status: string) => {
    const colors: Record<string, string> = {
      completed: 'bg-green-900/50 text-green-300 border-green-800',
      processing: 'bg-yellow-900/50 text-yellow-300 border-yellow-800',
      error: 'bg-red-900/50 text-red-300 border-red-800',
    };
    return (
      <span className={`px-2 py-0.5 text-xs border rounded ${colors[status] || 'bg-gray-900/50 text-gray-300 border-gray-700'}`}>
        {status}
      </span>
    );
  };

  return (
    <div className="h-full flex flex-col bg-[#1a1a2e] fade-in">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-[#2a2a3e]">
        <div className="flex items-center gap-3">
          <span className="text-2xl">{getDocIcon(source.doc_type)}</span>
          <div>
            <h3 className="font-medium text-white">{source.name}</h3>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="text-xs text-gray-400 uppercase">{source.doc_type}</span>
              <span className="text-xs text-gray-500">•</span>
              <span className="text-xs text-gray-400">{source.chunk_count} chunks</span>
              {getStatusBadge(source.status)}
            </div>
          </div>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 text-gray-400 hover:text-white hover:bg-[#2a2a3e] rounded transition-colors"
        >
          ×
        </button>
      </div>

      {/* Tabs */}
      {source.doc_type !== 'url' && (
        <div className="flex border-b border-[#2a2a3e]">
          <button
            onClick={() => setActiveTab('preview')}
            className={`px-4 py-2 text-sm transition-colors ${
              activeTab === 'preview'
                ? 'text-blue-400 border-b-2 border-blue-400'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            {source.doc_type === 'mp3' || source.doc_type === 'wav' ? '🎤 Transcript' : '📄 Preview'}
          </button>
          <button
            onClick={() => setActiveTab('chunks')}
            className={`px-4 py-2 text-sm transition-colors ${
              activeTab === 'chunks'
                ? 'text-blue-400 border-b-2 border-blue-400'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            📑 Chunks ({chunks.length})
          </button>
        </div>
      )}

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4">
        {isLoading ? (
          <div className="flex items-center justify-center h-full text-gray-400">
            <div className="flex items-center gap-2">
              <div className="flex gap-1">
                <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" />
                <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
              </div>
              <span>Loading...</span>
            </div>
          </div>
        ) : activeTab === 'preview' ? (
          <div className="text-sm text-gray-300 whitespace-pre-wrap font-mono leading-relaxed">
            {source.doc_type === 'mp3' || source.doc_type === 'wav' || source.doc_type === 'ogg'
              ? (source.transcript || 'No transcript available')
              : (source.text || 'No content available')}
          </div>
        ) : (
          <div className="space-y-3">
            {chunks.length === 0 ? (
              <p className="text-sm text-gray-500 text-center py-8">No chunks available</p>
            ) : (
              chunks.map((chunk, i) => (
                <div
                  key={chunk.id}
                  className="bg-[#2a2a3e] border border-[#3a3a5e] rounded-lg p-3 hover:border-blue-500/50 transition-colors"
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs text-blue-400 font-medium">
                      Chunk {chunk.metadata.chunk_index !== undefined ? chunk.metadata.chunk_index + 1 : i + 1} of {chunk.metadata.total_chunks || '?'}
                    </span>
                    {chunk.metadata.page && chunk.metadata.page !== 'N/A' && (
                      <span className="text-xs text-gray-400">Page {chunk.metadata.page}</span>
                    )}
                  </div>
                  <p className="text-xs text-gray-300 whitespace-pre-wrap leading-relaxed">
                    {chunk.text.substring(0, 500)}
                    {chunk.text.length > 500 && '...'}
                  </p>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}