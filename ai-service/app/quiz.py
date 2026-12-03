from concurrent.futures import ThreadPoolExecutor

from pypdf import PdfReader

from app.knowledge import (
    chunk_text,
    retrieve,
)

from app.llm import generate_json


def _schema():
    return {
        "type": "object",
        "properties": {
            "questions": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "question_text": {
                            "type": "string"
                        },
                        "question_type": {
                            "type": "string",
                            "enum": [
                                "mcq",
                                "fill_blank"
                            ]
                        },
                        "options": {
                            "type": "array",
                            "items": {
                                "type": "string"
                            }
                        },
                        "correct_answer": {
                            "type": "string"
                        },
                    },
                    "required": [
                        "question_text",
                        "question_type",
                        "options",
                        "correct_answer",
                    ],
                },
            }
        },
        "required": [
            "questions"
        ],
    }


def _generate_batch(
    context,
    count,
    mcq_weight,
    fill_weight
):
    schema = _schema()

    prompt = f"""
Generate exactly {count} quiz questions using ONLY
the supplied educational context.

Target approximately:
- {mcq_weight}% MCQ
- {fill_weight}% fill-in-the-blank

Rules:

1. Every MCQ must have exactly 4 options.
2. Every MCQ must have exactly one correct answer.
3. Every fill-in-the-blank question must have an empty
   options array.
4. Every answer must be supported by the supplied context.
5. Do not invent facts outside the context.
6. Return JSON only.
7. Follow the provided JSON schema exactly.

CONTEXT:
{context}
"""

    result = generate_json(
        prompt,
        schema,
        count,
    )

    if not result:
        return []

    questions = result.get(
        "questions",
        []
    )

    if not isinstance(questions, list):
        return []

    return questions


def _fallback(
    context,
    count,
    mcq_weight
):
    chunks = [
        c["content"] if isinstance(c, dict) else c
        for c in context
    ]

    out = []

    for i in range(count):
        text = (
            chunks[i % len(chunks)]
            if chunks
            else "the selected lecture material"
        )

        words = [
            w.strip(".,:;()[]")
            for w in text.split()
            if len(w) > 5
        ]

        answer = (
            words[0]
            if words
            else "concept"
        )

        if i < round(
            count * mcq_weight / 100
        ):
            out.append(
                {
                    "question_text":
                        "Which term is explicitly discussed "
                        "in the selected material?",

                    "question_type":
                        "mcq",

                    "options": [
                        answer,
                        "Unrelated term A",
                        "Unrelated term B",
                        "Unrelated term C",
                    ],

                    "correct_answer":
                        answer,
                }
            )

        else:
            out.append(
                {
                    "question_text":
                        "Fill in the blank with a term "
                        "from the selected material: ______",

                    "question_type":
                        "fill_blank",

                    "options": [],

                    "correct_answer":
                        answer,
                }
            )

    return out


def _generate(
    context_chunks,
    count,
    mcq,
    fill
):
    """
    Generate questions in batches.

    This prevents a very large request such as 100 questions
    from becoming one extremely large Gemini request.
    """

    batches = []

    remaining = count

    while remaining:
        n = min(
            25,
            remaining
        )

        batches.append(n)
        remaining -= n

    all_questions = []

    # Keep the prompt compact while sampling from across the whole source.
    # Sending every chunk repeatedly adds latency without helping coverage.
    context_limit = 16
    if len(context_chunks) > context_limit:
        indexes = [
            round(i * (len(context_chunks) - 1) / (context_limit - 1))
            for i in range(context_limit)
        ]
        context_chunks = [context_chunks[i] for i in indexes]

    context = "\n\n".join(c["content"] for c in context_chunks)

    # Run quiz batches concurrently so larger quizzes do not wait through
    # multiple serial provider round trips.
    with ThreadPoolExecutor(max_workers=min(4, len(batches))) as pool:
        results = pool.map(
            lambda n: _generate_batch(context, n, mcq, fill),
            batches,
        )
        for generated in results:
            all_questions.extend(generated)

    # If Gemini generated fewer questions than requested,
    # create development fallback questions.
    if len(all_questions) < count:
        missing = count - len(all_questions)

        all_questions.extend(
            _fallback(
                context_chunks,
                missing,
                mcq
            )
        )

    return all_questions[:count]


def from_pdf(
    source,
    source_name="Uploaded PDF",
    count=20,
    mcq_weight=70,
    fill_weight=30
):
    """
    Generate quiz questions from text extracted from uploaded PDF(s).

    Flow:

    PDF(s) → extract text → split into compact chunks → generate quiz
    """

    # `source` is extracted text from one or more uploaded PDFs.
    text = source if isinstance(source, str) else "\n".join(
        page.extract_text() or "" for page in PdfReader(source).pages
    )

    if not text.strip():
        raise ValueError(
            "The uploaded PDF contains no extractable text."
        )

    # A one-off quiz only needs text chunks. Building and embedding a
    # persistent knowledge base here needlessly delays the first generation.
    chunks = [
        {"content": content}
        for content in chunk_text(text)
    ]

    questions = _generate(
        chunks,
        count,
        mcq_weight,
        fill_weight
    )

    return {
        "questions": questions,
        "chunk_count":
            len(chunks),
    }


def from_knowledge(
    ids,
    count=20,
    mcq_weight=70,
    fill_weight=30
):
    """
    Generate quiz questions from existing knowledge bases.

    Existing embeddings/chunks are reused.
    No new chunking or embedding is performed here.
    """

    valid = [
        x for x in ids
        if x
    ]

    chunks = []

    for kid in valid:
        chunks.extend(
            retrieve(
                [kid],
                "main concepts definitions examples "
                "formulas important facts",
                top_k=12
            )
        )

    if not chunks:
        chunks = get_all_chunks(
            valid,
            limit=80
        )

    questions = _generate(
        chunks,
        count,
        mcq_weight,
        fill_weight
    )

    return {
        "questions": questions,
        "knowledge_base_ids": valid,
    }
