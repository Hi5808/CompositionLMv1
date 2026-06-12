"""
PDF Parser module using PyMuPDF (fitz).
Extracts text and page numbers from PDF files.
"""

import logging
from pathlib import Path
from typing import Dict, List

import fitz  # PyMuPDF

logger = logging.getLogger(__name__)


class PDFParser:
    """Parse PDF files and extract text with page metadata."""

    @staticmethod
    def extract_text(pdf_path: Path) -> List[Dict[str, str]]:
        """
        Extract text from a PDF file, returning chunks with page metadata.

        Args:
            pdf_path: Path to the PDF file

        Returns:
            List of dicts with 'text', 'page', 'source' keys
        """
        chunks = []
        source_name = pdf_path.name

        try:
            doc = fitz.open(str(pdf_path))
            total_pages = len(doc)

            for page_num in range(total_pages):
                page = doc[page_num]
                text = page.get_text("text")

                if text.strip():
                    chunks.append(
                        {
                            "text": text.strip(),
                            "page": page_num + 1,
                            "total_pages": total_pages,
                            "source": source_name,
                            "doc_type": "pdf",
                        }
                    )

            doc.close()
            logger.info(f"Extracted {len(chunks)} pages from {source_name}")

        except Exception as e:
            logger.error(f"Error parsing PDF {pdf_path}: {e}")
            raise

        return chunks

    @staticmethod
    def get_metadata(pdf_path: Path) -> Dict[str, str]:
        """Extract PDF metadata (title, author, etc.)."""
        metadata = {"source": pdf_path.name, "doc_type": "pdf"}

        try:
            doc = fitz.open(str(pdf_path))
            info = doc.metadata

            if info.get("title"):
                metadata["title"] = info["title"]
            if info.get("author"):
                metadata["author"] = info["author"]
            if info.get("pages"):
                metadata["page_count"] = str(info["pages"])
            else:
                metadata["page_count"] = str(len(doc))
            doc.close()
        except Exception as e:
            logger.error(f"Error reading PDF metadata: {e}")

        return metadata