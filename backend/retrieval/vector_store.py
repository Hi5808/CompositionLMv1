"""
Vector Store module using ChromaDB.
Handles storing, searching, and managing document embeddings.
"""

import logging
import uuid
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import chromadb
import numpy as np

from backend.config import settings
from backend.embedding.embedder import embedder

logger = logging.getLogger(__name__)


class VectorStore:
    """ChromaDB-based vector store for document embeddings."""

    def __init__(self, chroma_dir: Path = None):
        self.chroma_dir = chroma_dir or settings.CHROMA_DIR
        self.chroma_dir.mkdir(parents=True, exist_ok=True)
        self.persistent_client = chromadb.PersistentClient(
            path=str(self.chroma_dir),
        )
        logger.info("ChromaDB vector store initialized")

    def _get_or_create_collection(self, notebook_id: str) -> chromadb.Collection:
        """Get or create a Chroma collection for a notebook."""
        collection_name = f"notebook_{notebook_id}"
        try:
            collection = self.persistent_client.get_collection(name=collection_name)
        except Exception:
            collection = self.persistent_client.create_collection(
                name=collection_name,
                metadata={"hnsw:space": "cosine"},
            )
            logger.info(f"Created new collection: {collection_name}")
        return collection

    def add_documents(
        self,
        notebook_id: str,
        texts: List[str],
        metadata: List[Dict],
        source_name: str,
    ) -> List[str]:
        """
        Add documents to a notebook's vector store.

        Args:
            notebook_id: The notebook identifier
            texts: List of text chunks
            metadata: List of metadata dicts (one per text)
            source_name: Name of the source document

        Returns:
            List of generated document IDs
        """
        collection = self._get_or_create_collection(notebook_id)

        # Generate embeddings
        embeddings = embedder.embed_documents(texts)
        embeddings_list = embeddings.tolist() if isinstance(embeddings, np.ndarray) else embeddings

        # Generate unique IDs
        ids = [str(uuid.uuid4()) for _ in texts]

        # Add to ChromaDB
        collection.add(
            documents=texts,
            metadatas=metadata,
            ids=ids,
            embeddings=embeddings_list,
        )

        logger.info(f"Added {len(texts)} chunks to {source_name} in notebook {notebook_id}")
        return ids

    def search(
        self,
        notebook_id: str,
        query: str,
        top_k: int = None,
        filter_metadata: Optional[Dict] = None,
    ) -> List[Dict]:
        """
        Search for relevant chunks in a notebook.

        Args:
            notebook_id: The notebook identifier
            query: The search query
            top_k: Number of results to return
            filter_metadata: Optional metadata filter

        Returns:
            List of matching documents with metadata and distance
        """
        top_k = top_k or settings.TOP_K
        collection = self._get_or_create_collection(notebook_id)

        # Generate query embedding
        query_embedding = embedder.embed_query(query)
        query_embedding = query_embedding.tolist() if isinstance(query_embedding, np.ndarray) else query_embedding

        # Search
        results = collection.query(
            query_embeddings=[query_embedding],
            n_results=top_k,
            where=filter_metadata,
        )

        # Format results
        formatted_results = []
        for i in range(len(results["ids"][0])):
            formatted_results.append({
                "id": results["ids"][0][i],
                "text": results["documents"][0][i],
                "metadata": results["metadatas"][0][i],
                "distance": results["distances"][0][i] if results["distances"] else None,
            })

        return formatted_results

    def get_source_chunks(
        self,
        notebook_id: str,
        source_name: str,
    ) -> List[Dict]:
        """
        Get all chunks from a specific source document.

        Args:
            notebook_id: The notebook identifier
            source_name: Name of the source document

        Returns:
            List of chunks from that source
        """
        collection = self._get_or_create_collection(notebook_id)

        # Query all documents and filter by source
        all_results = collection.get(
            where={"source": source_name},
        )

        chunks = []
        for i in range(len(all_results["ids"])):
            chunks.append({
                "id": all_results["ids"][i],
                "text": all_results["documents"][i],
                "metadata": all_results["metadatas"][i],
            })

        return chunks

    def delete_source(self, notebook_id: str, source_name: str) -> bool:
        """Delete all chunks for a specific source document."""
        try:
            collection = self._get_or_create_collection(notebook_id)
            results = collection.get(where={"source": source_name})
            if results["ids"]:
                collection.delete(ids=results["ids"])
                logger.info(f"Deleted {len(results['ids'])} chunks for source '{source_name}' in notebook {notebook_id}")
            return True
        except Exception as e:
            logger.error(f"Error deleting source {source_name} from notebook {notebook_id}: {e}")
            return False

    def delete_notebook(self, notebook_id: str) -> bool:
        """Delete all data for a notebook."""
        collection_name = f"notebook_{notebook_id}"
        try:
            self.persistent_client.delete_collection(name=collection_name)
            logger.info(f"Deleted collection for notebook {notebook_id}")
            return True
        except Exception as e:
            logger.error(f"Error deleting notebook {notebook_id}: {e}")
            return False

    def get_collection_stats(self, notebook_id: str) -> Dict:
        """Get statistics for a notebook's collection."""
        try:
            collection = self._get_or_create_collection(notebook_id)
            count = collection.count()
            return {"notebook_id": notebook_id, "chunk_count": count}
        except Exception as e:
            return {"notebook_id": notebook_id, "error": str(e)}


# Global vector store instance
vector_store = VectorStore()