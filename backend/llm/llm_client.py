"""
LLM Client module for interacting with LM Studio via OpenAI-compatible API.
Handles chat completions and streaming responses.
"""

import json
import logging
from typing import AsyncGenerator, Dict, List, Optional

import httpx
from openai import AsyncOpenAI

from backend.config import settings

logger = logging.getLogger(__name__)


class LLMClient:
    """Client for LM Studio's local LLM API."""

    def __init__(self):
        self.client = AsyncOpenAI(
            api_key="not-needed",  # LM Studio doesn't require auth
            base_url=settings.LM_STUDIO_API_BASE,
        )
        # Don't cache the model name — read settings.LM_STUDIO_MODEL at call time so
        # the dropdown in the UI can switch models without restarting the server.

    async def check_connection(self) -> bool:
        """Check if LM Studio is running and accessible."""
        try:
            await self.client.models.list()
            return True
        except Exception as e:
            logger.error(f"LM Studio connection check failed: {type(e).__name__}: {e}")
            return False

    async def get_models(self) -> List[Dict[str, str]]:
        """Get available models from LM Studio."""
        try:
            models = await self.client.models.list()
            return [{"id": m.id, "name": m.id} for m in models.data]
        except Exception as e:
            logger.error(f"Failed to get models: {type(e).__name__}: {e}")
            return []

    async def chat_completion(
        self,
        messages: List[Dict[str, str]],
        temperature: float = 0.7,
        max_tokens: int = 2048,
        stream: bool = False,
        response_format: dict | None = None,
    ) -> str:
        """
        Get a chat completion from the LLM.

        Args:
            messages: List of message dicts with 'role' and 'content'
            temperature: Sampling temperature (0.0 - 1.0)
            max_tokens: Maximum tokens in response
            stream: Whether to stream the response

        Returns:
            The LLM's response as a string
        """
        try:
            if stream:
                return await self._stream_completion(
                    messages, temperature, max_tokens
                )
            else:
                kwargs: dict = dict(
                    model=settings.LM_STUDIO_MODEL,
                    messages=messages,
                    temperature=temperature,
                    max_tokens=max_tokens,
                    stream=False,
                )
                if response_format:
                    kwargs["response_format"] = response_format
                response = await self.client.chat.completions.create(**kwargs)
                return response.choices[0].message.content or ""
        except Exception as e:
            logger.error(f"LLM chat completion failed: {e}")
            return f"Error: Unable to get response from LM Studio. Make sure it's running. Details: {str(e)}"

    async def _stream_completion(
        self,
        messages: List[Dict[str, str]],
        temperature: float = 0.7,
        max_tokens: int = 2048,
    ) -> str:
        """Handle streaming completion and return full response."""
        full_response = ""
        try:
            stream = await self.client.chat.completions.create(
                model=settings.LM_STUDIO_MODEL,
                messages=messages,
                temperature=temperature,
                max_tokens=max_tokens,
                stream=True,
            )
            async for chunk in stream:
                if chunk.choices and chunk.choices[0].delta.content:
                    content = chunk.choices[0].delta.content
                    full_response += content
        except Exception as e:
            logger.error(f"Streaming failed: {e}")
            full_response = f"Error during streaming: {str(e)}"
        return full_response

    async def generate_chat_prompt(
        self,
        user_query: str,
        context_chunks: List[Dict[str, str]],
        chat_history: Optional[List[Dict[str, str]]] = None,
        temperature: float = 0.7,
    ) -> Dict[str, str]:
        """
        Build the system prompt and return messages for the LLM.

        Args:
            user_query: The user's question
            context_chunks: Retrieved document chunks with metadata
            chat_history: Previous messages in the conversation
            temperature: Sampling temperature

        Returns:
            Dict with 'messages' and 'sources' keys
        """
        # Build context string — deduplicate chunks from the same source/page
        context_parts = []
        sources = []
        seen_source_keys = set()
        for chunk in context_chunks:
            source_name = chunk.get("metadata", {}).get("source", "Unknown")
            page = chunk.get("metadata", {}).get("page", "N/A")
            context_parts.append(
                f"[{source_name}, p.{page}]\n{chunk.get('text', '')}"
            )
            key = f"{source_name}_{page}"
            if key not in seen_source_keys:
                sources.append({"name": source_name, "page": page})
                seen_source_keys.add(key)

        context_text = "\n\n".join(context_parts)

        system_message = """\
You are an expert research companion with deep general knowledge across all fields. \
You have access to the user's uploaded documents AND your own extensive training knowledge. \
Your job is to give the richest, most complete answer possible — the sources are a starting point, not a ceiling.

MANDATORY: YOU MUST GO BEYOND THE SOURCES.
After addressing what the sources say, you are required to:
- Explain the underlying concepts, mechanisms, or theory in your own words
- Add relevant context, background, or history the sources don't mention
- Connect the topic to related ideas, fields, or real-world applications
- Share what is broadly known or debated in the field on this topic
- Give concrete examples, analogies, or comparisons that make the ideas vivid

CITING SOURCES:
- Cite the source inline when you draw from it: (filename, p.X)
- When adding your own knowledge, introduce it naturally: "Beyond the sources...", "More broadly...", "In the wider field...", or simply continue without a marker — it's clear from context.

TONE:
- Write like a knowledgeable friend who has read the documents AND knows the subject deeply.
- Lead with the most important insight. Be direct and confident.
- Structure longer answers with headers or bullets. Keep short answers as prose.
- No filler, no padding, no restating the question.

IF SOURCES DON'T COVER IT:
Answer fully from your own knowledge and note: "The uploaded sources don't cover this — here's what I know:" \
Never refuse to answer just because a source doesn't mention it."""

        messages = [
            {"role": "system", "content": system_message},
        ]

        if chat_history:
            messages.extend(chat_history[-6:])

        messages.append(
            {
                "role": "user",
                "content": (
                    f"UPLOADED SOURCES:\n\n{context_text}\n\n"
                    f"---\n\n"
                    f"{user_query}"
                ),
            }
        )

        return {"messages": messages, "sources": sources}


# Global LLM client instance
llm_client = LLMClient()