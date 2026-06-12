"""
Web URL Parser module using trafilatura.
Extracts main content from web pages.
"""

import logging
from typing import Dict, List

import trafilatura

logger = logging.getLogger(__name__)


class WebParser:
    """Parse web URLs and extract main content text."""

    @staticmethod
    def extract_text(url: str) -> Dict[str, str]:
        """
        Extract main text content from a URL.

        Args:
            url: The URL to parse

        Returns:
            Dict with 'text', 'source', 'url' keys
        """
        try:
            downloaded = trafilatura.fetch_url(url)
            if downloaded is None:
                raise ValueError(f"Failed to fetch content from {url}")

            text = trafilatura.extract(
                downloaded,
                include_links=False,
                include_comments=False,
                output_format="text",
            )

            if not text or len(text.strip()) < 100:
                logger.warning(f"Little content extracted from {url}")

            return {
                "text": text.strip() if text else "",
                "source": url.split("//")[-1].split("/")[0] if "://" in url else url,
                "url": url,
                "doc_type": "url",
            }

        except Exception as e:
            logger.error(f"Error parsing URL {url}: {e}")
            raise ValueError(f"Failed to extract content from URL: {str(e)}")

    @staticmethod
    def extract_with_defaults(url: str) -> Dict[str, str]:
        """Extract with more aggressive default settings."""
        try:
            downloaded = trafilatura.fetch_url(url)
            if downloaded is None:
                raise ValueError(f"Failed to fetch content from {url}")

            text = trafilatura.extract(
                downloaded,
                include_links=True,
                include_comments=False,
                output_format="text",
                include_tables=True,
            )

            return {
                "text": text.strip() if text else "",
                "source": url.split("//")[-1].split("/")[0] if "://" in url else url,
                "url": url,
                "doc_type": "url",
            }

        except Exception as e:
            logger.error(f"Error parsing URL {url}: {e}")
            raise ValueError(f"Failed to extract content from URL: {str(e)}")