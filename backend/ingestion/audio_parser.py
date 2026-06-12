"""
Audio Parser module using OpenAI's Whisper.
Transcribes audio files to text.
"""

import logging
from pathlib import Path
from typing import Dict

logger = logging.getLogger(__name__)


class AudioParser:
    """Parse audio files and transcribe them to text."""

    @staticmethod
    async def transcribe(audio_path: Path) -> Dict[str, str]:
        """
        Transcribe an audio file to text using Whisper.

        Args:
            audio_path: Path to the audio file

        Returns:
            Dict with 'text', 'source', 'language' keys
        """
        try:
            # Import whisper inside the function to avoid import issues
            # if whisper isn't installed yet
            import whisper

            logger.info(f"Transcribing audio: {audio_path.name}")

            # Load model (use "base" for faster processing, "medium" for better accuracy)
            model = whisper.load_model("base")

            # Transcribe
            result = model.transcribe(str(audio_path), language="en")

            return {
                "text": result.get("text", ""),
                "source": audio_path.name,
                "language": result.get("language", "en"),
                "duration": result.get("segments", [{}])[0].get("end", 0)
                if result.get("segments")
                else 0,
                "doc_type": "audio",
            }

        except ImportError:
            logger.error("Whisper not installed. Install with: pip install whisper")
            raise ValueError(
                "Whisper is not installed. Install it for audio transcription: "
                "pip install whisper"
            )
        except Exception as e:
            logger.error(f"Error transcribing audio {audio_path}: {e}")
            raise ValueError(f"Failed to transcribe audio: {str(e)}")

    @staticmethod
    async def transcribe_with_whisper_large(audio_path: Path) -> Dict[str, str]:
        """Transcribe with larger model for better accuracy."""
        try:
            import whisper

            logger.info(f"Transcribing with larger model: {audio_path.name}")

            model = whisper.load_model("medium")
            result = model.transcribe(str(audio_path), language="en")

            return {
                "text": result.get("text", ""),
                "source": audio_path.name + " (medium model)",
                "language": result.get("language", "en"),
                "doc_type": "audio",
            }

        except ImportError:
            raise ValueError(
                "Whisper is not installed. Install with: pip install whisper"
            )
        except Exception as e:
            logger.error(f"Error transcribing audio: {e}")
            raise ValueError(f"Failed to transcribe audio: {str(e)}")