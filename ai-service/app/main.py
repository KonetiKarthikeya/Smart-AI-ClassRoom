from fastapi import (
    FastAPI,
    UploadFile,
    File,
    Form,
    HTTPException,
)

from pydantic import BaseModel, Field

from pathlib import Path

import tempfile
import shutil
import os
import json
import io
import re
import zipfile
import xml.etree.ElementTree as ET


from app.notes import generate_notes

from app.quiz import (
    from_pdf,
    from_knowledge,
)

from app.doubt import answer

from app.knowledge import (
    create_knowledge_base,
    delete_knowledge_base,
)

from pypdf import PdfReader


app = FastAPI(
    title="Smart AI Classroom - AI Service",
    version="3.0"
)


def _extract_pptx_text(data):
    """Read slide text from a PPTX package using the standard library."""
    ns = {"a": "http://schemas.openxmlformats.org/drawingml/2006/main"}
    with zipfile.ZipFile(io.BytesIO(data)) as presentation:
        slide_paths = [
            name for name in presentation.namelist()
            if re.fullmatch(r"ppt/slides/slide\d+\.xml", name)
        ]
        slide_paths.sort(key=lambda name: int(re.search(r"slide(\d+)", name).group(1)))
        slide_texts = []
        for slide_number, path in enumerate(slide_paths, 1):
            root = ET.fromstring(presentation.read(path))
            text = " ".join(
                (node.text or "").strip()
                for node in root.findall(".//a:t", ns)
                if (node.text or "").strip()
            )
            if text:
                slide_texts.append(f"Slide {slide_number}: {text}")
    return "\n\n".join(slide_texts)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": "fastapi-ai",
        "version": "3.0"
    }


# ---------------------------------------------------------
# Lecture Notes
# ---------------------------------------------------------

@app.post("/notes/generate")
async def notes_generate(
    audio: UploadFile = File(...),
    title: str = Form("Lecture"),
    source_filename: str = Form(""),
    source_mime_type: str = Form(""),
):
    suffix = (
        Path(
            source_filename or audio.filename or "audio.wav"
        ).suffix
        or ".wav"
    )

    fd, temp = tempfile.mkstemp(
        suffix=suffix
    )

    os.close(fd)

    Path(temp).unlink(
        missing_ok=True
    )

    p = Path(temp)

    try:
        with p.open("wb") as f:
            shutil.copyfileobj(
                audio.file,
                f
            )

        return generate_notes(
            str(p),
            title,
            source_filename or audio.filename,
            source_mime_type,
        )

    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(
            status_code=500,
            detail=str(e)
        )

    finally:
        p.unlink(
            missing_ok=True
        )


# ---------------------------------------------------------
# Quiz from PDF
# ---------------------------------------------------------

@app.post("/quiz/from-pdf")
async def quiz_pdf(
    pdfs: list[UploadFile] = File(...),
    count: int = Form(20),
    mcq_weight: int = Form(70),
    fill_weight: int = Form(30),
):
    temp_paths = []

    try:
        texts = []
        filenames = []
        for pdf in pdfs:
            fd, temp = tempfile.mkstemp(suffix=".pdf")
            os.close(fd)
            p = Path(temp)
            temp_paths.append(p)
            p.write_bytes(await pdf.read())
            text = "\n".join(page.extract_text() or "" for page in PdfReader(str(p)).pages)
            if text.strip():
                texts.append(text)
                filenames.append(pdf.filename or "uploaded.pdf")

        if not texts:
            raise ValueError("The uploaded PDFs contain no extractable text.")

        return from_pdf(
            "\n\n".join(texts),
            ", ".join(filenames),
            max(5, min(count, 100)),
            mcq_weight,
            fill_weight
        )

    except Exception as e:
        import traceback

        print("\n" + "=" * 80)
        print("QUIZ GENERATION ERROR")
        print("=" * 80)

        traceback.print_exc()

        print("=" * 80)
        print(f"ERROR MESSAGE: {e}")
        print("=" * 80 + "\n")

        raise HTTPException(
            status_code=500,
            detail=str(e)
        )

    finally:
        for p in temp_paths:
            p.unlink(missing_ok=True)


# ---------------------------------------------------------
# Quiz from Existing Knowledge Bases
# ---------------------------------------------------------

class KnowledgeQuiz(BaseModel):
    knowledge_base_ids: list[str] = Field(
        min_length=1
    )

    count: int = 20

    mcq_weight: int = 70

    fill_weight: int = 30


@app.post("/quiz/from-knowledge")
def quiz_knowledge(
    x: KnowledgeQuiz
):
    try:
        return from_knowledge(
            x.knowledge_base_ids,
            max(5, min(x.count, 100)),
            x.mcq_weight,
            x.fill_weight
        )

    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=str(e)
        )


# ---------------------------------------------------------
# AI Doubt Solver
# ---------------------------------------------------------

class DoubtRequest(BaseModel):
    question: str

    knowledge_base_ids: list[str] = Field(default_factory=list)

    history: list[dict] = []

    top_k: int = 6


@app.post("/doubt")
def doubt(
    x: DoubtRequest
):
    try:
        return answer(
            x.question,
            x.knowledge_base_ids,
            x.history,
            x.top_k
        )

    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=str(e)
        )


@app.post("/doubt/with-file")
async def doubt_with_file(
    question: str = Form(...),
    knowledge_base_ids: str = Form("[]"),
    history: str = Form("[]"),
    top_k: int = Form(6),
    attachments: list[UploadFile] = File(...),
):
    try:
        ids = json.loads(knowledge_base_ids)
        recent_history = json.loads(history)
        if not isinstance(ids, list) or not isinstance(recent_history, list):
            raise ValueError("Invalid chat context.")

        attachment_texts = []
        media_files = []
        total_bytes = 0
        if not attachments:
            raise ValueError("Attach at least one PDF or image.")

        for attachment in attachments:
            data = await attachment.read(20 * 1024 * 1024 + 1)
            total_bytes += len(data)
            if total_bytes > 20 * 1024 * 1024:
                raise ValueError("Combined attachments must be 20 MB or smaller.")

            mime_type = attachment.content_type or ""
            filename = attachment.filename or "Attached file"
            if mime_type == "application/pdf" or filename.lower().endswith(".pdf"):
                text = "\n".join(
                    page.extract_text() or ""
                    for page in PdfReader(io.BytesIO(data)).pages
                )
                if text.strip():
                    attachment_texts.append({"text": text, "name": filename})
                else:
                    # Let Gemini read scanned/image-only PDFs directly.
                    media_files.append({
                        "data": data,
                        "mime_type": "application/pdf",
                        "name": filename,
                    })
            elif filename.lower().endswith(".pptx") or mime_type == "application/vnd.openxmlformats-officedocument.presentationml.presentation":
                slide_text = _extract_pptx_text(data)
                if not slide_text.strip():
                    raise ValueError(f"No readable slide text was found in {filename}.")
                attachment_texts.append({"text": slide_text, "name": filename})
            elif mime_type in {"image/png", "image/jpeg", "image/webp", "image/gif"}:
                media_files.append({"data": data, "mime_type": mime_type, "name": filename})
            else:
                raise ValueError(f"Unsupported attachment: {filename}. Upload PDFs, PPTX presentations, or PNG, JPG, WEBP, or GIF images.")

        kwargs = {
            "question": question,
            "knowledge_base_ids": ids,
            "history": recent_history,
            "top_k": max(1, min(top_k, 12)),
            "attachment_texts": attachment_texts,
            "media_files": media_files,
        }

        return answer(**kwargs)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


# ---------------------------------------------------------
# Create Knowledge Base from PDF
# ---------------------------------------------------------

@app.post("/knowledge/from-pdf")
async def knowledge_from_pdf(
    pdf: UploadFile = File(...)
):
    fd, temp = tempfile.mkstemp(
        suffix=".pdf"
    )

    os.close(fd)

    p = Path(temp)

    try:
        p.write_bytes(
            await pdf.read()
        )

        text = "\n".join(
            page.extract_text() or ""
            for page in PdfReader(
                str(p)
            ).pages
        )

        if not text.strip():
            raise ValueError(
                "PDF contains no extractable text."
            )

        return create_knowledge_base(
            text,
            pdf.filename or "Uploaded PDF",
            "student_pdf"
        )

    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=str(e)
        )

    finally:
        p.unlink(
            missing_ok=True
        )


# ---------------------------------------------------------
# Create Knowledge Base from Text
# ---------------------------------------------------------

class KnowledgeRequest(BaseModel):
    text: str

    title: str = "Uploaded Document"

    source_type: str = "pdf"

    source_id: str | None = None


@app.post("/knowledge/create")
def knowledge_create(
    x: KnowledgeRequest
):
    try:
        return create_knowledge_base(
            x.text,
            x.title,
            x.source_type,
            x.source_id
        )

    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=str(e)
        )


@app.delete("/knowledge/{knowledge_base_id}")
def knowledge_delete(knowledge_base_id: str):
    try:
        return {"success": True, "deleted": delete_knowledge_base(knowledge_base_id)}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
