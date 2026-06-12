'use client';

import { useState, useRef, useCallback } from 'react';

interface UploadPanelProps {
  notebookId: string;
  onUploadComplete: () => void;
}

export default function UploadPanel({ notebookId, onUploadComplete }: UploadPanelProps) {
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [url, setUrl] = useState('');
  const [urlLoading, setUrlLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const SUPPORTED_TYPES = [
    'application/pdf',
    'text/plain',
    'text/markdown',
    'text/csv',
    'application/json',
    'audio/mpeg',
    'audio/wav',
    'audio/ogg',
    'audio/flac',
    'audio/aac',
    'audio/mp4',
  ];

  const SUPPORTED_EXTENSIONS = ['.pdf', '.txt', '.md', '.csv', '.json', '.mp3', '.wav', '.ogg', '.flac', '.aac', '.m4a'];

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
  }, []);

  const handleDrop = useCallback(async (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);

    const files = Array.from(e.dataTransfer.files);
    for (const file of files) {
      await uploadFile(file);
    }
  }, [notebookId]);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files) {
      const fileArray = Array.from(files);
      for (const file of fileArray) {
        await uploadFile(file);
      }
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const uploadFile = async (file: File) => {
    setUploading(true);
    setError(null);
    setSuccess(null);

    const ext = file.name.split('.').pop()?.toLowerCase();
    if (!ext || !SUPPORTED_EXTENSIONS.includes(`.${ext}`)) {
      setError(`Unsupported file type: .${ext}`);
      setUploading(false);
      return;
    }

    try {
      const formData = new FormData();
      formData.append('file', file);

      const response = await fetch(`/api/notebooks/${notebookId}/sources/upload`, {
        method: 'POST',
        headers: {
          // Don't set Content-Type - let browser set it with boundary
        },
        body: formData,
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.detail || 'Upload failed');
      }

      setSuccess(`Successfully uploaded: ${file.name}`);
      onUploadComplete();
    } catch (err: any) {
      setError(err.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleUrlSubmit = async () => {
    if (!url.trim()) return;
    setUrlLoading(true);
    setError(null);
    setSuccess(null);

    try {
      const response = await fetch(`/api/notebooks/${notebookId}/sources/url`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notebook_id: notebookId, url: url.trim() }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.detail || 'Failed to add URL');
      }

      setSuccess(`Successfully added URL: ${url.trim()}`);
      setUrl('');
      onUploadComplete();
    } catch (err: any) {
      setError(err.message || 'Failed to add URL');
    } finally {
      setUrlLoading(false);
    }
  };

  return (
    <div className="p-4 space-y-4 fade-in">
      {/* Upload header */}
      <div>
        <h3 className="font-medium text-white mb-1">Add Sources</h3>
        <p className="text-xs text-gray-400">Upload files or add URLs to this notebook</p>
      </div>

      {/* Success/Error messages */}
      {success && (
        <div className="px-3 py-2 bg-green-900/30 border border-green-800 rounded text-green-300 text-sm flex items-center gap-2">
          <span>✓</span> {success}
          <button onClick={() => setSuccess(null)} className="ml-auto opacity-60 hover:opacity-100">
            ×
          </button>
        </div>
      )}

      {error && (
        <div className="px-3 py-2 bg-red-900/30 border border-red-800 rounded text-red-300 text-sm flex items-center gap-2">
          <span>✗</span> {error}
          <button onClick={() => setError(null)} className="ml-auto opacity-60 hover:opacity-100">
            ×
          </button>
        </div>
      )}

      {/* Drag & Drop Zone */}
      <div
        className={`dropzone p-6 text-center cursor-pointer ${
          dragOver ? 'dragover' : ''
        }`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={SUPPORTED_EXTENSIONS.map((ext) => `.${ext.replace('.', '')}`).join(',')}
          onChange={handleFileSelect}
          className="hidden"
        />
        <span className="text-3xl block mb-2">📁</span>
        {uploading ? (
          <p className="text-sm text-blue-400">Processing file...</p>
        ) : (
          <>
            <p className="text-sm text-gray-300">
              <span className="font-medium text-blue-400">Click to upload</span> or drag & drop
            </p>
            <p className="text-xs text-gray-500 mt-1">
              PDF, TXT, MD, CSV, JSON, MP3, WAV, OGG, FLAC
            </p>
          </>
        )}
      </div>

      {/* Divider */}
      <div className="flex items-center gap-2">
        <div className="flex-1 h-px bg-[#2a2a3e]" />
        <span className="text-xs text-gray-500">OR</span>
        <div className="flex-1 h-px bg-[#2a2a3e]" />
      </div>

      {/* URL Input */}
      <div>
        <label className="text-sm text-gray-400 mb-1 block">Add from URL</label>
        <div className="flex gap-2">
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://example.com/article"
            className="flex-1 px-3 py-2 bg-[#2a2a3e] border border-[#3a3a5e] rounded text-white placeholder-gray-500 text-sm focus:outline-none focus:border-blue-500"
            onKeyDown={(e) => e.key === 'Enter' && handleUrlSubmit()}
          />
          <button
            onClick={handleUrlSubmit}
            disabled={!url.trim() || urlLoading}
            className="px-3 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-700 disabled:cursor-not-allowed text-white rounded text-sm transition-colors"
          >
            {urlLoading ? '...' : 'Add'}
          </button>
        </div>
        <p className="text-xs text-gray-500 mt-1">
          Supported: Articles, documentation, web pages
        </p>
      </div>

      {/* Supported formats info */}
      <div className="pt-2 border-t border-[#2a2a3e]">
        <p className="text-xs text-gray-500">
          <strong className="text-gray-400">Supported formats:</strong>
        </p>
        <div className="flex flex-wrap gap-1 mt-1">
          {['PDF', 'TXT', 'MD', 'CSV', 'JSON', 'MP3', 'WAV', 'OGG', 'FLAC'].map((fmt) => (
            <span key={fmt} className="px-1.5 py-0.5 bg-[#2a2a3e] text-gray-400 text-xs rounded">
              {fmt}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}