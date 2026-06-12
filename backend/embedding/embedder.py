"""
Embedding module using sentence-transformers.
Handles text chunking and vector embedding generation.
"""

import logging
from typing import Dict, List

import numpy as np
from sentence_transformers import SentenceTransformer

from backend.config import settings

logger = logging.getLogger(__name__)


class Embedder:
    """Generate embeddings for text using local sentence-transformers model."""

    def __init__(self):
        self.model = None
        self.model_name = settings.EMBEDDING_MODEL
        self._load_model()

    def _load_model(self):
        """Load the embedding model."""
        try:
            logger.info(f"Loading embedding model: {self.model_name}")
            self.model = SentenceTransformer(self.model_name)
            logger.info(f"Embedding model loaded successfully: {self.model_name}")
        except Exception as e:
            logger.error(f"Failed to load embedding model: {e}")
            raise

    def embed_documents(self, texts: List[str]) -> np.ndarray:
        """
        Generate embeddings for a list of texts.

        Args:
            texts: List of text strings to embed

        Returns:
            NumPy array of embeddings
        """
        if not texts:
            return np.array([])

        try:
            embeddings = self.model.encode(texts)
            logger.info(f"Generated {len(embeddings)} embeddings ({embeddings.shape})")
            return np.array(embeddings)
        except Exception as e:
            logger.error(f"Error generating embeddings: {e}")
            raise

    def embed_query(self, text: str) -> np.ndarray:
        """
        Generate embedding for a single query text.

        Args:
            text: The query text

        Returns:
            NumPy array of the embedding
        """
        try:
            embedding = self.model.encode(text)
            return np.array(embedding)
        except Exception as e:
            logger.error(f"Error embedding query: {e}")
            raise

    @staticmethod
    def chunk_text(
        text: str, chunk_size: int = None, overlap: int = None
    ) -> List[Dict[str, str]]:
        """
        Split text into overlapping chunks.

        Args:
            text: The input text to chunk
            chunk_size: Maximum tokens per chunk (default from settings)
            overlap: Number of overlapping tokens (default from settings)

        Returns:
            List of dicts with 'text', 'chunk_index', 'total_chunks' keys
        """
        chunk_size = chunk_size or settings.CHUNK_SIZE
        overlap = overlap or settings.CHUNK_OVERLAP

        # Split by paragraphs first for better coherence
        paragraphs = text.split("\n\n")
        chunks = []
        current_chunk = ""
        chunk_index = 0

        for paragraph in paragraphs:
            paragraph = paragraph.strip()
            if not paragraph:
                continue

            # If adding this paragraph exceeds chunk size, save current chunk
            if len(current_chunk) > 0:
                current_text = current_chunk + "\n\n" + paragraph
                if len(current_text.split()) > chunk_size:
                    # Save current chunk
                    chunks.append({
                        "text": current_chunk.strip(),
                        "chunk_index": chunk_index,
                    })
                    # Start new chunk with overlap
                    words = current_chunk.split()
                    overlap_words = words[-overlap:] if len(words) > overlap else words
                    current_chunk = " ".join(overlap_words) + "\n\n" + paragraph
                    chunk_index += 1
                else:
                    current_chunk = current_text
            else:
                current_chunk = paragraph

        # Don't forget the last chunk
        if current_chunk.strip():
            chunks.append({
                "text": current_chunk.strip(),
                "chunk_index": chunk_index,
            })

        # Add total_chunks after all chunks are created
        total_chunks = len(chunks)
        for chunk in chunks:
            chunk["total_chunks"] = total_chunks

        logger.info(f"Chunked text into {total_chunks} chunks (size={chunk_size}, overlap={overlap})")
        return chunks


# Global embedder instance
embedder = Embedder()