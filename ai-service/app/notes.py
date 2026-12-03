from app.config import OUT, WHISPER_MODEL, WHISPER_DEVICE, WHISPER_COMPUTE_TYPE
from faster_whisper import BatchedInferencePipeline, WhisperModel
import html
import base64
import os
import tempfile
import time
from pathlib import Path
from app.llm import generate_json
from app.knowledge import create_knowledge_base
from app.media import VIDEO_EXTENSIONS, extract_video_audio
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import (
    SimpleDocTemplate,
    Paragraph,
    Spacer,
    ListFlowable,
    ListItem
)
from reportlab.lib.enums import TA_CENTER

_TRANSCRIBER = WhisperModel(
    WHISPER_MODEL,
    device=WHISPER_DEVICE,
    compute_type=WHISPER_COMPUTE_TYPE
)
_BATCH_TRANSCRIBER = BatchedInferencePipeline(model=_TRANSCRIBER)

def transcribe(audio_path):
    started = time.perf_counter()
    segments, info = _BATCH_TRANSCRIBER.transcribe(
        audio_path,
        language="en",
        vad_filter=True,
        beam_size=1,
        batch_size=8,
        condition_on_previous_text=False,
    )

    segments = list(segments)
    transcript = " ".join(
        segment.text.strip()
        for segment in segments
        if segment.text.strip()
    ).strip()

    print("Detected language:", info.language)
    print("Audio duration:", info.duration)
    print("Transcript characters:", len(transcript))
    print(f"[Notes] Transcription finished in {time.perf_counter() - started:.1f}s")

    if not transcript:
        raise ValueError(
            "No speech detected. Check that the audio contains clear, audible speech."
        )

    return transcript

def build_notes(transcript,title_hint='Lecture'):
    schema={'type':'object','properties':{
        'title':{'type':'string'},'topic':{'type':'string'},'overview':{'type':'string'},
        'key_concepts':{'type':'array','items':{'type':'string'}},
        'lesson_sections':{'type':'array','items':{'type':'object','properties':{'heading':{'type':'string'},'points':{'type':'array','items':{'type':'string'}}},'required':['heading','points']}},
        'definitions':{'type':'array','items':{'type':'object','properties':{'term':{'type':'string'},'definition':{'type':'string'}},'required':['term','definition']}},
        'examples':{'type':'array','items':{'type':'string'}},'formulas':{'type':'array','items':{'type':'string'}},'important_points':{'type':'array','items':{'type':'string'}},'revision_summary':{'type':'string'}
    },'required':['title','topic','overview','key_concepts','lesson_sections','definitions','examples','formulas','important_points','revision_summary']}
    prompt=f'''Create structured university lecture notes from the transcript below. Preserve factual meaning and do not invent information. Include only concepts supported by the transcript. Set the topic to a concise description of the main subject actually discussed in the transcript. The title hint may be the uploaded audio or video filename; do not use that filename as the topic unless it accurately describes the lecture content.\nTitle hint: {title_hint}\nTRANSCRIPT:\n{transcript}'''
    try:
        result = generate_json(prompt, schema)
        if result:
                return result
    except Exception as e:
        print(f"LLM note generation failed: {e}")
    return {'title':title_hint or 'Lecture Notes','topic':'Lecture','overview':transcript[:1500],'key_concepts':[],'lesson_sections':[{'heading':'Transcript','points':[transcript[:4000]]}],'definitions':[],'examples':[],'formulas':[],'important_points':[],'revision_summary':transcript[:700]}

def make_pdf(notes,path):
    styles=getSampleStyleSheet();styles['Title'].alignment=TA_CENTER
    body=styles['BodyText'];body.leading=15
    doc=SimpleDocTemplate(str(path),pagesize=A4,rightMargin=42,leftMargin=42,topMargin=42,bottomMargin=42)
    topic = (notes.get('topic') or '').strip()
    pdf_title = topic or notes.get('title') or 'Lecture Notes'
    doc.title = pdf_title
    story=[Paragraph(html.escape(pdf_title),styles['Title']),Spacer(1,14)]
    sections=[('Overview','overview'),('Key Concepts','key_concepts'),('Lesson Sections','lesson_sections'),('Definitions','definitions'),('Examples','examples'),('Formulas','formulas'),('Important Points','important_points'),('Quick Revision','revision_summary')]
    for heading,key in sections:
        story.append(Paragraph(heading,styles['Heading2']));val=notes.get(key,[])
        if isinstance(val,str):story.append(Paragraph(html.escape(val).replace('\n','<br/>'),body))
        elif key=='lesson_sections':
            for sec in val:story.append(Paragraph(html.escape(sec.get('heading','Section')),styles['Heading3']));story.append(ListFlowable([ListItem(Paragraph(html.escape(str(x)),body)) for x in sec.get('points',[])],bulletType='bullet'))
        elif key=='definitions':
            for item in val:story.append(Paragraph(f"<b>{html.escape(str(item.get('term','')))}</b>: {html.escape(str(item.get('definition','')))}",body))
        else:story.append(ListFlowable([ListItem(Paragraph(html.escape(str(x)),body)) for x in val],bulletType='bullet'))
        story.append(Spacer(1,8))
    doc.build(story)

def generate_notes(
    audio_path,
    title_hint="Lecture",
    source_filename=None,
    source_mime_type="",
):
    started = time.perf_counter()
    source_extension = Path(source_filename or audio_path).suffix.lower()
    converted_path = None

    if source_mime_type.startswith("video/") or source_extension in VIDEO_EXTENSIONS:
        conversion_started = time.perf_counter()
        fd, converted_path = tempfile.mkstemp(suffix=".wav")
        os.close(fd)
        try:
            extract_video_audio(audio_path, converted_path)
        except Exception as exc:
            Path(converted_path).unlink(missing_ok=True)
            if isinstance(exc, ValueError):
                raise
            raise ValueError(f"Could not extract audio from the video: {exc}") from exc
        audio_path = converted_path
        print(f"[Notes] Video audio extraction finished in {time.perf_counter() - conversion_started:.1f}s")

    try:
        transcript = transcribe(audio_path)
        if not transcript.strip():
            raise ValueError("Speech-to-text returned an empty transcript.")
        notes_started = time.perf_counter()
        notes = build_notes(transcript, title_hint)
        print(f"[Notes] AI note generation finished in {time.perf_counter() - notes_started:.1f}s")
        embedding_started = time.perf_counter()
        kb = create_knowledge_base(
            transcript,
            notes["title"],
            source_type="lecture_audio",
        )
        print(f"[Notes] Knowledge base creation finished in {time.perf_counter() - embedding_started:.1f}s")
        pdf_path = OUT / f"{kb['knowledge_base_id']}.pdf"
        pdf_started = time.perf_counter()
        make_pdf(notes, pdf_path)
        print(f"[Notes] PDF creation finished in {time.perf_counter() - pdf_started:.1f}s")
        print(f"[Notes] Total processing finished in {time.perf_counter() - started:.1f}s")
        return {
            "transcript": transcript,
            "notes": notes,
            "knowledge_base_id": kb["knowledge_base_id"],
            "chunk_count": kb["chunk_count"],
            "pdf_filename": pdf_path.name,
            "pdf_base64": base64.b64encode(pdf_path.read_bytes()).decode("ascii"),
        }
    finally:
        if converted_path:
            Path(converted_path).unlink(missing_ok=True)
