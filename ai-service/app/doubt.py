import json

from google.genai import types

from app.config import KB
from app.knowledge import retrieve, retrieve_text_chunks
from app.llm import generate_json


def _knowledge_name(knowledge_base_id):
    meta_path = KB / knowledge_base_id / "meta.json"
    try:
        return json.loads(meta_path.read_text(encoding="utf-8")).get("title") or "Knowledge Base"
    except (OSError, ValueError):
        return "Knowledge Base"


def answer(
    question,
    knowledge_base_ids,
    history=None,
    top_k=6,
    attachment_texts=None,
    media_files=None,
):
    hits = retrieve(knowledge_base_ids, question, top_k)
    attachment_texts = attachment_texts or []
    media_files = media_files or []
    for item in attachment_texts:
        hits.extend(retrieve_text_chunks(item["text"], question, item["name"], 4))
    hits.sort(key=lambda hit: hit.get("score", 0), reverse=True)
    hits = hits[:top_k + min(4 * len(attachment_texts), 24)]

    context = "\n\n".join(
        f"SOURCE: {hit.get('source_name') or _knowledge_name(hit.get('knowledge_base_id', ''))}\n{hit['content']}"
        for hit in hits
    )
    source_names = list(dict.fromkeys(
        hit.get("source_name") or _knowledge_name(hit.get("knowledge_base_id", ""))
        for hit in hits
    ))
    source_names.extend(item["name"] for item in media_files)
    source_names = list(dict.fromkeys(source_names))

    schema = {
        "type": "object",
        "properties": {
            "answer": {"type": "string"},
            "sources": {"type": "array", "items": {"type": "string"}},
        },
        "required": ["answer", "sources"],
    }
    prompt = f"""You are a classroom tutor. Answer the student's question using the supplied retrieved knowledge and attached images or scanned PDFs, if present. If the material does not contain the answer, say so clearly. Explain briefly and do not invent facts. Include the exact names of the sources used in the sources array.
RETRIEVED KNOWLEDGE:
{context or '[No matching stored text chunks were found.]'}
ATTACHED FILES: {[item['name'] for item in attachment_texts + media_files] or 'None'}
QUESTION:
{question}
RECENT CHAT:
{history or []}
AVAILABLE SOURCE NAMES: {source_names}
"""
    media_parts = [
        types.Part.from_bytes(data=item["data"], mime_type=item["mime_type"])
        for item in media_files
    ]
    result = generate_json(prompt, schema, media_parts=media_parts)
    if result:
        result["sources"] = source_names
        return result
    return {
        "answer": "I could not find this topic in the available knowledge sources.",
        "sources": source_names,
    }
