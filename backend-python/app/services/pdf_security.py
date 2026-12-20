import io
import re

from pypdf import PdfReader, apply_configuration

MAX_RESUME_PAGES = 15
MAX_RESUME_TEXT_LENGTH = 40_000


class PdfValidationError(ValueError):
    def __init__(self, reason: str) -> None:
        self.reason = reason
        super().__init__(reason)


def extract_validated_pdf_text(content: bytes) -> str:
    stream = io.BytesIO(content)
    try:
        with apply_configuration(
            maximum_declared_stream_length=10_000_000,
            array_based_stream_maximum_output_length=10_000_000,
            jbig2_maximum_output_length=10_000_000,
            lzw_maximum_output_length=10_000_000,
            run_length_maximum_output_length=10_000_000,
            zlib_maximum_output_length=10_000_000,
            brotli_maximum_output_length=10_000_000,
            image_maximum_buffer_size=10_000_000,
            stream_decoding_work_maximum_length=20_000_000,
            stream_parsing_work_maximum_count=500_000,
            page_tree_maximum_entries=1_000,
            page_tree_maximum_depth=20,
            page_tree_maximum_page_entries=10_000,
        ):
            reader = PdfReader(stream, strict=True)
            if reader.is_encrypted:
                raise PdfValidationError("encrypted")

            pages = reader.pages
            page_count = len(pages)
            if page_count == 0:
                raise PdfValidationError("empty")
            if page_count > MAX_RESUME_PAGES:
                raise PdfValidationError("too_many_pages")

            parts: list[str] = []
            remaining = MAX_RESUME_TEXT_LENGTH
            for page in pages:
                if remaining <= 0:
                    break
                page_text = page.extract_text() or ""
                safe_text = "".join(
                    char
                    for char in page_text
                    if char in "\t\n\r" or (ord(char) >= 32 and ord(char) != 127)
                )
                bounded_text = safe_text[:remaining]
                parts.append(bounded_text)
                remaining -= len(bounded_text)

        joined_text = re.sub(r"--\s*\d+\s+of\s+\d+\s*--", " ", " ".join(parts))
        text = re.sub(r"\s+", " ", joined_text).strip()
        if not text:
            raise PdfValidationError("empty")
        return text[:MAX_RESUME_TEXT_LENGTH]
    except PdfValidationError:
        raise
    except Exception as exc:
        raise PdfValidationError("malformed") from exc
    finally:
        stream.close()
