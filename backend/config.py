"""
Configuration module for CompositionLM.
Loads settings from .env file with sensible defaults.
"""

import os
from pathlib import Path
from dotenv import load_dotenv

# Load .env file from project root
env_path = Path(__file__).parent.parent / ".env"
load_dotenv(dotenv_path=env_path)


class Settings:
    """Application settings loaded from environment variables."""

    # LM Studio Configuration
    LM_STUDIO_URL: str = os.getenv("LM_STUDIO_URL", "http://127.0.0.1:1234")
    LM_STUDIO_MODEL: str = os.getenv("LM_STUDIO_MODEL", "")
    LM_STUDIO_API_BASE: str = os.getenv("LM_STUDIO_API_BASE", "http://127.0.0.1:1234/v1")

    # Embedding Configuration
    EMBEDDING_MODEL: str = os.getenv("EMBEDDING_MODEL", "all-MiniLM-L6-v2")
    CHUNK_SIZE: int = int(os.getenv("CHUNK_SIZE", "500"))
    CHUNK_OVERLAP: int = int(os.getenv("CHUNK_OVERLAP", "100"))
    TOP_K: int = int(os.getenv("TOP_K", "5"))

    # Server Configuration
    FASTAPI_HOST: str = os.getenv("FASTAPI_HOST", "0.0.0.0")
    FASTAPI_PORT: int = int(os.getenv("FASTAPI_PORT", "8000"))
    FRONTEND_PORT: int = int(os.getenv("FRONTEND_PORT", "3000"))

    # Storage Configuration
    DATA_DIR: Path = Path(__file__).parent.parent / os.getenv("DATA_DIR", "data")
    CHROMA_DIR: Path = Path(__file__).parent.parent / os.getenv("CHROMA_DIR", "chroma-data")

    # Supported file types
    SUPPORTED_DOCUMENT_TYPES: list = ["pdf", "txt", "md", "csv", "json"]
    SUPPORTED_AUDIO_TYPES: list = ["mp3", "wav", "ogg", "flac", "aac", "m4a"]
    SUPPORTED_UPLOAD_TYPES: list = SUPPORTED_DOCUMENT_TYPES + SUPPORTED_AUDIO_TYPES

    def __init__(self):
        """Ensure required directories exist."""
        self.DATA_DIR.mkdir(parents=True, exist_ok=True)
        self.CHROMA_DIR.mkdir(parents=True, exist_ok=True)


# Global settings instance
settings = Settings()