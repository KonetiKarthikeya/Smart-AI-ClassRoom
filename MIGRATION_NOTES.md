# Migration notes

The earlier Smart AI Classroom implementation mixed AI logic with the Node backend. This version keeps Node as the main application backend and moves AI responsibilities behind FastAPI.

## Node owns
- Authentication and roles
- 9-digit unique student MIS
- MongoDB models
- Quiz sessions/questions/attempts/results
- QR generation and mobile join URL
- Student/faculty dashboards
- File upload transport
- Calling the AI service over HTTP
- Persistent lecture note metadata and PDFs

## Python/FastAPI owns
- Faster-Whisper transcription
- Gemini lecture-note generation
- Chunking
- Embedding generation
- Persistent Knowledge Base files
- FAISS retrieval when available
- Gemini doubt answering
- Quiz generation from PDF context
- Quiz generation from selected existing Knowledge Bases

## Knowledge Base principle
A lecture note is processed once:
1. transcript is created;
2. transcript is chunked;
3. embeddings are generated;
4. embeddings/chunks are persisted under `ai-service/data/knowledge_bases/<id>`.

Later doubt questions and multi-note quizzes reuse those stored chunks/embeddings. Only the query is embedded for semantic retrieval; the lecture document is not re-chunked/re-embedded for every query.
