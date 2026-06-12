"""
CompositionLM - Main FastAPI Application
A local-only, source-grounded AI assistant with notebook management.
"""

import httpx
import logging
import os
import tempfile
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from backend.config import settings
from backend.embedding.embedder import embedder
from backend.ingestion.audio_parser import AudioParser
from backend.ingestion.pdf_parser import PDFParser
from backend.ingestion.web_parser import WebParser
from backend.llm.llm_client import llm_client
from backend.notebooks.notebook_manager import notebook_manager
from backend.retrieval.vector_store import vector_store

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger(__name__)

# Create FastAPI app
app = FastAPI(
    title="CompositionLM",
    description="A local-only, source-grounded AI assistant powered by LM Studio",
    version="1.0.0",
)

# CORS middleware for frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ============================================================
# Pydantic Models for Request/Response
# ============================================================

class NotebookCreate(BaseModel):
    name: str
    description: str = ""

class NotebookUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None

class ChatRequest(BaseModel):
    notebook_id: str
    message: str
    temperature: float = 0.7

class URLSourceRequest(BaseModel):
    notebook_id: str
    url: str

class MindMapRequest(BaseModel):
    source_ids: Optional[List[str]] = None  # None = use all sources

class DocumentInfo(BaseModel):
    id: str
    name: str
    doc_type: str
    status: str
    chunk_count: int
    created_at: str

class ChatMessage(BaseModel):
    id: str
    role: str
    content: str
    sources: List[Dict] = []
    created_at: str

class SourceResponse(BaseModel):
    id: str
    name: str
    doc_type: str
    status: str
    chunk_count: int
    text: Optional[str] = None
    transcript: Optional[str] = None

# ============================================================
# Startup Event
# ============================================================

@app.on_event("startup")
async def startup_event():
    """Initialize the application on startup."""
    logger.info("=" * 60)
    logger.info("CompositionLM starting up...")
    logger.info(f"LM Studio URL: {settings.LM_STUDIO_API_BASE}")
    logger.info(f"LM Studio Model: {settings.LM_STUDIO_MODEL}")
    logger.info(f"Embedding Model: {settings.EMBEDDING_MODEL}")
    logger.info(f"Data Directory: {settings.DATA_DIR}")
    logger.info(f"Chroma Directory: {settings.CHROMA_DIR}")
    logger.info("=" * 60)

@app.on_event("shutdown")
async def shutdown_event():
    """Clean up on shutdown."""
    logger.info("CompositionLM shutting down...")

# ============================================================
# Health & Config Endpoints
# ============================================================

@app.get("/api/health")
async def health_check():
    """Check if the application is running."""
    return {
        "status": "healthy",
        "timestamp": datetime.utcnow().isoformat(),
        "version": "1.0.0",
    }

@app.get("/api/config")
async def get_config():
    """Get current configuration and LM Studio status."""
    lm_connected = await llm_client.check_connection()
    lm_models = []
    loaded_model = settings.LM_STUDIO_MODEL  # may be empty — caller must select one

    if lm_connected:
        lm_models = await llm_client.get_models()

    return {
        "lm_studio": {
            "url": settings.LM_STUDIO_API_BASE,
            "model": loaded_model,
            "connected": lm_connected,
            "available_models": lm_models,
        },
        "embedding": {
            "model": settings.EMBEDDING_MODEL,
            "chunk_size": settings.CHUNK_SIZE,
            "chunk_overlap": settings.CHUNK_OVERLAP,
            "top_k": settings.TOP_K,
        },
        "supported_types": {
            "documents": settings.SUPPORTED_DOCUMENT_TYPES,
            "audio": settings.SUPPORTED_AUDIO_TYPES,
        },
    }

@app.post("/api/config")
async def update_config(config: dict):
    """Update configuration."""
    if "lm_studio" in config and "model" in config["lm_studio"]:
        settings.LM_STUDIO_MODEL = config["lm_studio"]["model"]
    return {"message": "Configuration updated"}

@app.get("/api/v1/models")
async def get_lm_models():
    """Get available models from LM Studio."""
    try:
        lm_models = await llm_client.get_models()
        return {"data": lm_models}
    except Exception as e:
        logger.error(f"Failed to get LM Studio models: {e}")
        return {"data": []}

async def _unload_all_instances(http_client: httpx.AsyncClient) -> list:
    """Query /api/v1/models and unload every loaded instance. Returns list of unloaded IDs."""
    unloaded = []
    try:
        resp = await http_client.get(f"{settings.LM_STUDIO_URL}/api/v1/models", timeout=10.0)
        if resp.status_code == 200:
            for model in resp.json().get("models", []):
                for instance in model.get("loaded_instances", []):
                    iid = instance.get("id")
                    if iid:
                        await http_client.post(
                            f"{settings.LM_STUDIO_URL}/api/v1/models/unload",
                            json={"instance_id": iid},
                        )
                        logger.info(f"Unloaded instance: {iid}")
                        unloaded.append(iid)
    except Exception as e:
        logger.warning(f"Unload sweep failed: {e}")
    return unloaded


@app.post("/api/v1/models/unload")
async def unload_model():
    """Unload all currently loaded models from LM Studio."""
    async with httpx.AsyncClient(timeout=30.0) as http_client:
        unloaded = await _unload_all_instances(http_client)
    return {"message": f"Unloaded: {unloaded}" if unloaded else "No models were loaded"}


@app.post("/api/v1/models/load")
async def load_model(model_id: str):
    """Unload all loaded models then load the requested model in LM Studio."""
    try:
        async with httpx.AsyncClient(timeout=120.0) as http_client:
            # Unload every currently loaded instance first
            await _unload_all_instances(http_client)

            # Load the new model
            response = await http_client.post(
                f"{settings.LM_STUDIO_URL}/api/v1/models/load",
                json={"model": model_id},
            )
            response.raise_for_status()
            data = response.json()

        settings.LM_STUDIO_MODEL = model_id
        logger.info(f"Loaded model: {model_id} (instance: {data.get('instance_id')})")
        return {"message": f"Model {model_id} loaded", "instance_id": data.get("instance_id")}
    except Exception as e:
        logger.error(f"Failed to load model: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to load model: {str(e)}")

# ============================================================
# Notebook CRUD Endpoints
# ============================================================

@app.post("/api/notebooks", response_model=Dict)
async def create_notebook(notebook: NotebookCreate):
    """Create a new notebook."""
    result = notebook_manager.create_notebook(notebook.name, notebook.description)
    return result

@app.get("/api/notebooks", response_model=List[Dict])
async def list_notebooks():
    """List all notebooks."""
    return notebook_manager.list_notebooks()

@app.get("/api/notebooks/{notebook_id}", response_model=Dict)
async def get_notebook(notebook_id: str):
    """Get a single notebook."""
    notebook = notebook_manager.get_notebook(notebook_id)
    if not notebook:
        raise HTTPException(status_code=404, detail="Notebook not found")
    return notebook

@app.delete("/api/notebooks/{notebook_id}")
async def delete_notebook(notebook_id: str):
    """Delete a notebook and all its data."""
    notebook_manager.delete_notebook(notebook_id)
    vector_store.delete_notebook(notebook_id)
    return {"message": f"Notebook {notebook_id} deleted successfully"}

@app.patch("/api/notebooks/{notebook_id}", response_model=Dict)
async def update_notebook(notebook_id: str, notebook: NotebookUpdate):
    """Update a notebook."""
    result = notebook_manager.update_notebook(notebook_id, notebook.name, notebook.description)
    if not result:
        raise HTTPException(status_code=404, detail="Notebook not found")
    return result

# ============================================================
# Document Management Endpoints
# ============================================================

@app.get("/api/notebooks/{notebook_id}/sources", response_model=List[Dict])
async def list_sources(notebook_id: str):
    """List all sources in a notebook."""
    # Verify notebook exists
    if not notebook_manager.get_notebook(notebook_id):
        raise HTTPException(status_code=404, detail="Notebook not found")
    return notebook_manager.list_documents(notebook_id)

@app.post("/api/notebooks/{notebook_id}/sources/upload")
async def upload_source(notebook_id: str, file: UploadFile = File(...)):
    """Upload a file as a source document."""
    # Verify notebook exists
    if not notebook_manager.get_notebook(notebook_id):
        raise HTTPException(status_code=404, detail="Notebook not found")

    # Validate file type
    ext = str(file.filename).rsplit(".", 1)[-1].lower() if "." in str(file.filename) else ""
    if ext not in settings.SUPPORTED_UPLOAD_TYPES:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type: {ext}. Supported: {settings.SUPPORTED_UPLOAD_TYPES}",
        )

    # Create temp file
    temp_dir = tempfile.mkdtemp()
    temp_path = Path(temp_dir) / file.filename
    with open(temp_path, "wb") as f:
        content = await file.read()
        f.write(content)

    try:
        # Add document record
        doc_info = notebook_manager.add_document(
            notebook_id=notebook_id,
            name=file.filename,
            doc_type=ext,
            file_path=str(temp_path),
        )

        # Process based on type
        if ext in settings.SUPPORTED_DOCUMENT_TYPES:
            await _process_document(temp_path, doc_info["id"], notebook_id)
        elif ext in settings.SUPPORTED_AUDIO_TYPES:
            await _process_audio(temp_path, doc_info["id"], notebook_id)

        return {
            "message": "Source uploaded and processed",
            "document": doc_info,
        }

    except Exception as e:
        logger.error(f"Error processing uploaded file: {e}")
        notebook_manager.update_document_status(doc_info["id"], "error")
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        # Clean up temp file after processing (don't delete yet - needed for viewing)
        pass

@app.post("/api/notebooks/{notebook_id}/sources/url")
async def add_url_source(notebook_id: str, request: URLSourceRequest):
    """Add a URL as a source document."""
    # Verify notebook exists
    if not notebook_manager.get_notebook(notebook_id):
        raise HTTPException(status_code=404, detail="Notebook not found")

    try:
        # Extract content from URL
        extracted = WebParser.extract_text(request.url)

        if not extracted.get("text") or len(extracted["text"]) < 100:
            raise HTTPException(status_code=400, detail="Could not extract meaningful content from URL")

        # Add document record
        doc_info = notebook_manager.add_document(
            notebook_id=notebook_id,
            name=extracted["source"],
            doc_type="url",
            url=request.url,
        )

        # Chunk and embed the text
        chunks = embedder.chunk_text(extracted["text"])
        if chunks:
            # Prepare metadata for each chunk
            metadata_list = [
                {
                    "source": extracted["source"],
                    "url": request.url,
                    "doc_type": "url",
                    "chunk_index": i,
                    "total_chunks": len(chunks),
                }
                for i in range(len(chunks))
            ]

            # Add to vector store
            vector_store.add_documents(
                notebook_id=notebook_id,
                texts=[c["text"] for c in chunks],
                metadata=metadata_list,
                source_name=extracted["source"],
            )

        # Update document status
        notebook_manager.update_document_status(doc_info["id"], "completed", len(chunks))

        return {
            "message": "URL source added and processed",
            "document": doc_info,
        }

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error processing URL: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/sources/{doc_id}")
async def get_source(doc_id: str):
    """Get source document details."""
    doc = notebook_manager.get_document(doc_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")

    response = SourceResponse(
        id=doc["id"],
        name=doc["name"],
        doc_type=doc["doc_type"],
        status=doc["status"],
        chunk_count=doc["chunk_count"],
    )

    # Include text for text-based documents
    if doc["doc_type"] in settings.SUPPORTED_DOCUMENT_TYPES:
        response.text = _read_file_content(doc["file_path"]) if doc.get("file_path") else None

    # Include transcript for audio
    if doc.get("transcript"):
        response.transcript = doc["transcript"]

    return response

@app.get("/api/sources/{doc_id}/chunks")
async def get_source_chunks(notebook_id: str, doc_id: str):
    """Get all chunks for a source document."""
    doc = notebook_manager.get_document(doc_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")

    chunks = vector_store.get_source_chunks(notebook_id, doc["name"])
    return {"document": doc_id, "chunks": chunks, "total": len(chunks)}

@app.delete("/api/sources/{doc_id}")
async def delete_source(notebook_id: str, doc_id: str):
    """Delete a source document."""
    doc = notebook_manager.get_document(doc_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")

    if doc["notebook_id"] != notebook_id:
        raise HTTPException(status_code=400, detail="Document does not belong to this notebook")

    notebook_manager.delete_document(doc_id)
    vector_store.delete_source(notebook_id, doc["name"])
    return {"message": "Source deleted"}

@app.get("/api/notebooks/{notebook_id}/sources/export")
async def export_sources(notebook_id: str):
    """Export all sources from a notebook as JSON."""
    if not notebook_manager.get_notebook(notebook_id):
        raise HTTPException(status_code=404, detail="Notebook not found")

    sources = notebook_manager.list_documents(notebook_id)
    
    # Get full content for each source
    export_data = []
    for source in sources:
        source_data = {
            "id": source["id"],
            "name": source["name"],
            "doc_type": source["doc_type"],
            "status": source["status"],
            "chunk_count": source["chunk_count"],
            "created_at": source["created_at"],
        }
        
        # Add content for text-based documents
        if source["doc_type"] in settings.SUPPORTED_DOCUMENT_TYPES and source.get("file_path"):
            source_data["content"] = _read_file_content(source["file_path"])
        
        # Add transcript for audio
        if source.get("transcript"):
            source_data["transcript"] = source["transcript"]
        
        export_data.append(source_data)
    
    return {
        "notebook_id": notebook_id,
        "notebook_name": notebook_manager.get_notebook(notebook_id)["name"],
        "exported_at": datetime.utcnow().isoformat(),
        "total_sources": len(export_data),
        "sources": export_data,
    }

# ============================================================
# Chat Endpoints
# ============================================================

@app.post("/api/notebooks/{notebook_id}/chat")
async def chat(notebook_id: str, request: ChatRequest):
    """Chat with the AI using retrieved context from notebook sources."""
    # Verify notebook exists
    if not notebook_manager.get_notebook(notebook_id):
        raise HTTPException(status_code=404, detail="Notebook not found")

    try:
        # Get chat history
        chat_history = notebook_manager.get_chat_history(notebook_id)
        history_messages = [
            {"role": m["role"], "content": m["content"]}
            for m in chat_history[-10:]
        ]

        # Search for relevant chunks
        relevant_chunks = vector_store.search(notebook_id, request.message, top_k=settings.TOP_K)

        if not relevant_chunks:
            response_text = (
                "I don't have any sources in this notebook to draw from. "
                "Please add some documents first."
            )
            sources = []
        else:
            # Build prompt for LLM
            prompt_data = await llm_client.generate_chat_prompt(
                user_query=request.message,
                context_chunks=relevant_chunks,
                chat_history=history_messages,
                temperature=request.temperature,
            )

            # Get LLM response
            response_text = await llm_client.chat_completion(
                messages=prompt_data["messages"],
                temperature=request.temperature,
            )

            # Format sources for display
            sources = []
            seen = set()
            for chunk in relevant_chunks:
                src_name = chunk.get("metadata", {}).get("source", "Unknown")
                page = chunk.get("metadata", {}).get("page", "N/A")
                src_key = f"{src_name}_{page}"
                if src_key not in seen:
                    sources.append({"name": src_name, "page": page})
                    seen.add(src_key)

        # Save messages to database
        notebook_manager.add_message(
            notebook_id=notebook_id,
            role="user",
            content=request.message,
        )
        notebook_manager.add_message(
            notebook_id=notebook_id,
            role="assistant",
            content=response_text,
            sources=sources,
        )

        return {
            "message": response_text,
            "sources": sources,
            "query": request.message,
        }

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Chat error for notebook {notebook_id}: {e}")
        raise HTTPException(status_code=500, detail=f"Chat failed: {str(e)}")


@app.post("/api/notebooks/{notebook_id}/chat/stream")
async def chat_stream(notebook_id: str, request: ChatRequest):
    """Stream chat response as Server-Sent Events."""
    import json as _json

    if not notebook_manager.get_notebook(notebook_id):
        raise HTTPException(status_code=404, detail="Notebook not found")

    async def generate():
        full_response = ""
        sources: list = []
        try:
            chat_history = notebook_manager.get_chat_history(notebook_id)
            history_messages = [
                {"role": m["role"], "content": m["content"]}
                for m in chat_history[-10:]
            ]

            relevant_chunks = vector_store.search(notebook_id, request.message, top_k=settings.TOP_K)

            if not relevant_chunks:
                msg = (
                    "I don't have any sources in this notebook to draw from. "
                    "Please add some documents first."
                )
                yield f"data: {_json.dumps({'token': msg})}\n\n"
                full_response = msg
            else:
                prompt_data = await llm_client.generate_chat_prompt(
                    user_query=request.message,
                    context_chunks=relevant_chunks,
                    chat_history=history_messages,
                    temperature=request.temperature,
                )

                seen: set = set()
                for chunk in relevant_chunks:
                    src_name = chunk.get("metadata", {}).get("source", "Unknown")
                    page = chunk.get("metadata", {}).get("page", "N/A")
                    key = f"{src_name}_{page}"
                    if key not in seen:
                        sources.append({"name": src_name, "page": page})
                        seen.add(key)

                stream = await llm_client.client.chat.completions.create(
                    model=settings.LM_STUDIO_MODEL,
                    messages=prompt_data["messages"],
                    temperature=request.temperature,
                    max_tokens=4096,
                    stream=True,
                )
                async for chunk in stream:
                    if chunk.choices and chunk.choices[0].delta.content:
                        token = chunk.choices[0].delta.content
                        full_response += token
                        yield f"data: {_json.dumps({'token': token})}\n\n"

            yield f"data: {_json.dumps({'sources': sources})}\n\n"

            notebook_manager.add_message(notebook_id=notebook_id, role="user", content=request.message)
            notebook_manager.add_message(
                notebook_id=notebook_id, role="assistant",
                content=full_response, sources=sources,
            )

            yield "data: [DONE]\n\n"

        except Exception as e:
            logger.error(f"Stream chat error: {e}")
            yield f"data: {_json.dumps({'error': str(e)})}\n\n"
            yield "data: [DONE]\n\n"

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.post("/api/notebooks/{notebook_id}/mindmap")
async def generate_mindmap(notebook_id: str, request: MindMapRequest = MindMapRequest()):
    """Generate a detailed mind map from selected (or all) notebook sources using the active LLM."""
    import json
    import re

    if not notebook_manager.get_notebook(notebook_id):
        raise HTTPException(status_code=404, detail="Notebook not found")

    all_sources = notebook_manager.list_documents(notebook_id)
    if not all_sources:
        raise HTTPException(status_code=400, detail="Add some sources before generating a mind map.")

    # Filter to selected sources (or use all if none specified)
    if request.source_ids:
        sources = [s for s in all_sources if s["id"] in request.source_ids]
        if not sources:
            raise HTTPException(status_code=400, detail="None of the selected sources were found.")
    else:
        sources = all_sources

    # Distribute chunk budget evenly across all selected sources (no source count cap)
    total_chunk_budget = 48
    chunks_per_source = max(2, total_chunk_budget // max(len(sources), 1))

    text_parts: list[str] = []
    for source in sources:
        source_chunks = vector_store.get_source_chunks(notebook_id, source["name"])
        for chunk in source_chunks[:chunks_per_source]:
            text = chunk.get("text", "").strip()
            if text:
                text_parts.append(f"[{source['name']}]\n{text[:400]}")

    if not text_parts:
        raise HTTPException(status_code=400, detail="No indexed content found. Make sure sources have finished processing.")

    # Hard-cap content at ~5000 chars (~1250 tokens) so the JSON response
    # has room to complete even on small-context models (8k tokens).
    combined = "\n\n".join(text_parts)
    if len(combined) > 5000:
        combined = combined[:5000]

    prompt = (
        "Read the following research document content and create a multi-level mind map.\n\n"
        "Return ONLY valid JSON — no markdown fences, no prose — in this exact shape:\n"
        '{\n'
        '  "nodes": [\n'
        '    {"id": "1", "label": "Central Theme",  "group": "main"},\n'
        '    {"id": "2", "label": "Major Theme",     "group": "concept"},\n'
        '    {"id": "3", "label": "Sub-theme",       "group": "subconcept"},\n'
        '    {"id": "4", "label": "Specific Detail", "group": "detail"}\n'
        '  ],\n'
        '  "edges": [\n'
        '    {"source": "1", "target": "2", "label": "encompasses"},\n'
        '    {"source": "2", "target": "3", "label": "includes"},\n'
        '    {"source": "3", "target": "4", "label": "shown by"}\n'
        '  ]\n'
        '}\n\n'
        "Requirements:\n"
        "- Exactly 1 node with group \"main\"\n"
        "- 4–8 nodes with group \"concept\" — major themes connected to main\n"
        "- 4–8 nodes with group \"subconcept\" — secondary themes connected to a concept\n"
        "- 6–12 nodes with group \"detail\" — specific points connected to a concept or subconcept\n"
        "- Every non-main node must be reachable from main via edges\n"
        "- Edge labels: describe the relationship (e.g. \"causes\", \"defines\", \"requires\", \"leads to\")\n"
        "- All node labels: 2–5 words maximum\n"
        "- Return ONLY the JSON object, nothing else\n\n"
        f"Content:\n{combined}"
    )

    messages = [
        {"role": "system", "content": "You output only valid JSON. No markdown, no prose, no code fences."},
        {"role": "user", "content": prompt},
    ]

    raw = await llm_client.chat_completion(
        messages=messages,
        temperature=0.3,
        max_tokens=2500,
        response_format={
            "type": "json_schema",
            "json_schema": {
                "name": "mindmap",
                "strict": False,
                "schema": {
                    "type": "object",
                    "properties": {
                        "nodes": {
                            "type": "array",
                            "items": {
                                "type": "object",
                                "properties": {
                                    "id":    {"type": "string"},
                                    "label": {"type": "string"},
                                    "group": {"type": "string", "enum": ["main", "concept", "subconcept", "detail"]},
                                },
                                "required": ["id", "label", "group"],
                            },
                        },
                        "edges": {
                            "type": "array",
                            "items": {
                                "type": "object",
                                "properties": {
                                    "source": {"type": "string"},
                                    "target": {"type": "string"},
                                    "label":  {"type": "string"},
                                },
                                "required": ["source", "target"],
                            },
                        },
                    },
                    "required": ["nodes", "edges"],
                },
            },
        },
    )

    # Try progressively looser parses to handle code-fenced or prefixed responses
    data = None
    candidates = [
        raw.strip(),
        re.sub(r"```(?:json)?", "", raw).replace("```", "").strip(),
    ]
    json_match = re.search(r"\{[\s\S]*\}", raw)
    if json_match:
        candidates.append(json_match.group())

    for text in candidates:
        try:
            data = json.loads(text)
            break
        except Exception:
            continue

    if not data or "nodes" not in data or "edges" not in data:
        logger.error(f"LLM mind map raw output: {raw[:500]}")
        raise HTTPException(
            status_code=500,
            detail="The LLM did not return a valid mind map structure. Try a more capable model.",
        )

    # Persist so the frontend can reload without regenerating
    mindmap_dir = settings.DATA_DIR / "mindmaps"
    mindmap_dir.mkdir(parents=True, exist_ok=True)
    (mindmap_dir / f"{notebook_id}.json").write_text(json.dumps(data), encoding="utf-8")

    return data


@app.get("/api/notebooks/{notebook_id}/mindmap")
async def get_mindmap(notebook_id: str):
    """Return the last saved mind map for a notebook."""
    if not notebook_manager.get_notebook(notebook_id):
        raise HTTPException(status_code=404, detail="Notebook not found")
    import json as _json
    path = settings.DATA_DIR / "mindmaps" / f"{notebook_id}.json"
    if not path.exists():
        raise HTTPException(status_code=404, detail="No saved mind map")
    return _json.loads(path.read_text(encoding="utf-8"))


@app.get("/api/notebooks/{notebook_id}/search")
async def search_notebook(notebook_id: str, q: str, k: int = 5):
    """Semantic search over a notebook's indexed content."""
    if not notebook_manager.get_notebook(notebook_id):
        raise HTTPException(status_code=404, detail="Notebook not found")
    results = vector_store.search(notebook_id, q, top_k=k)
    return {"query": q, "results": results}


@app.get("/api/notebooks/{notebook_id}/chat/history")
async def get_chat_history(notebook_id: str):
    """Get chat history for a notebook."""
    if not notebook_manager.get_notebook(notebook_id):
        raise HTTPException(status_code=404, detail="Notebook not found")

    messages = notebook_manager.get_chat_history(notebook_id)
    return {"messages": messages, "total": len(messages)}

@app.delete("/api/notebooks/{notebook_id}/chat/history")
async def clear_chat_history(notebook_id: str):
    """Clear chat history for a notebook."""
    if not notebook_manager.get_notebook(notebook_id):
        raise HTTPException(status_code=404, detail="Notebook not found")

    notebook_manager.clear_chat_history(notebook_id)
    return {"message": "Chat history cleared"}

# ============================================================
# Utility: Read file content
# ============================================================

def _read_file_content(file_path: str) -> Optional[str]:
    """Read and return file content."""
    try:
        with open(file_path, "r", encoding="utf-8") as f:
            content = f.read()
            # Limit content size
            return content[:50000] if len(content) > 50000 else content
    except Exception as e:
        logger.error(f"Error reading file: {e}")
        return None

# ============================================================
# Utility: Process document (chunk + embed)
# ============================================================

async def _process_document(file_path: Path, doc_id: str, notebook_id: str):
    """Process a document file: extract text, chunk, and embed."""
    ext = str(file_path).rsplit(".", 1)[-1].lower()

    if ext == "pdf":
        pages = PDFParser.extract_text(file_path)
        texts = [p["text"] for p in pages if len(p["text"]) > 50]
        metadata_list = [
            {
                "source": file_path.name,
                "page": p.get("page", i + 1),
                "total_pages": p.get("total_pages", 0),
                "doc_type": "pdf",
                "chunk_index": i,
                "total_chunks": len(texts),
            }
            for i, p in enumerate(pages)
        ]
    else:
        # Text files (txt, md, csv, json)
        with open(file_path, "r", encoding="utf-8") as f:
            text = f.read()
        chunks = embedder.chunk_text(text)
        texts = [c["text"] for c in chunks]
        metadata_list = [
            {
                "source": file_path.name,
                "page": "N/A",
                "doc_type": ext,
                "chunk_index": i,
                "total_chunks": len(texts),
            }
            for i in range(len(texts))
        ]

    if not texts:
        notebook_manager.update_document_status(doc_id, "error")
        return

    # Add to vector store with correct notebook_id
    vector_store.add_documents(
        notebook_id=notebook_id,
        texts=texts,
        metadata=metadata_list,
        source_name=file_path.name,
    )

    # Update status
    notebook_manager.update_document_status(doc_id, "completed", len(texts))

# ============================================================
# Utility: Process audio file
# ============================================================

async def _process_audio(file_path: Path, doc_id: str, notebook_id: str):
    """Process an audio file: transcribe, store transcript, and embed chunks."""
    result = await AudioParser.transcribe(file_path)

    if not result.get("text") or len(result["text"]) < 10:
        notebook_manager.update_document_status(doc_id, "error")
        return

    transcript = result["text"]
    notebook_manager.update_document_transcript(doc_id, transcript)

    chunks = embedder.chunk_text(transcript)
    if chunks:
        metadata_list = [
            {
                "source": file_path.name,
                "page": "N/A",
                "doc_type": "audio",
                "chunk_index": i,
                "total_chunks": len(chunks),
            }
            for i in range(len(chunks))
        ]
        vector_store.add_documents(
            notebook_id=notebook_id,
            texts=[c["text"] for c in chunks],
            metadata=metadata_list,
            source_name=file_path.name,
        )

    notebook_manager.update_document_status(doc_id, "completed", len(chunks))
    return result

# ============================================================
# Run with: uvicorn backend.main:app --reload
# ============================================================

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "backend.main:app",
        host=settings.FASTAPI_HOST,
        port=settings.FASTAPI_PORT,
        reload=True,
    )