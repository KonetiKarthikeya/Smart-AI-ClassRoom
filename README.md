# Smart AI Classroom — Node + FastAPI AI Architecture (v3)

This project preserves the original Smart AI Classroom intuition while separating application/backend work from AI processing.

## Architecture

React/Vite (5173) -> Node/Express (5000) -> FastAPI AI service (8000) -> Whisper / Gemini / Sentence Transformers / FAISS
                              |
                              -> MongoDB

## Modules

### Faculty
- Quiz generation from one uploaded PDF.
- Quiz generation from multiple previously generated lecture notes.
- Lecture audio -> Faster-Whisper STT -> Gemini structured notes -> PDF.
- Newly generated lecture-note PDFs are stored in MongoDB GridFS, so every authenticated faculty and student account can view the shared notes from the app. Existing server-local PDFs remain readable and can be migrated after setting `MIGRATE_LEGACY_LECTURE_PDFS=true` in `backend/.env`.
- Every generated lecture note creates a persistent Knowledge Base with chunks + embeddings.
- Live quiz session remains active when faculty changes dashboard tabs.
- QR code for every live session.
- Live student tracking: online status, attempts, submitted, marks, average %, warnings.

### Student
- Student registration requires exactly 9 numeric digits for MIS and MongoDB unique constraint.
- Join by session code or QR.
- QR join works on a phone when PC and phone share the same LAN/Wi-Fi.
- Proctoring: tab/window changes, blur, copy/cut/paste, context menu, restricted shortcuts, fullscreen request; second warning auto-submits.
- Result history with marks, percentage, attempts, average score and proctoring flags.
- AI Doubt Solver retrieves existing Knowledge Base chunks from lecture notes or uploaded PDFs; embeddings/chunks are not rebuilt per query.
- Lecture notes viewer.

## Run on Windows / VS Code

### 1. MongoDB
Use MongoDB Atlas or local MongoDB.

### 2. Node backend
```powershell
cd backend
copy .env.example .env
npm install
npm run dev
```
Edit `.env` with `MONGO_URI`, `JWT_SECRET`, and the FastAPI URL.

### 3. FastAPI AI service
Open a second terminal:
```powershell
cd ai-service
python -m venv .venv
.venv\Scripts\activate
copy .env.example .env
pip install -r requirements.txt
```
Put your Gemini API key in `ai-service/.env`.
Start:
```powershell
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```
Test: http://127.0.0.1:8000/health

### 4. React frontend
Open a third terminal:
```powershell
cd frontend
copy .env.example .env
npm install
npm run dev
```
Test: http://127.0.0.1:5173

## Mobile QR setup

Find your PC Wi-Fi IPv4:
```powershell
ipconfig
```
Example: `192.168.0.142`.

Set `frontend/.env`:
```env
VITE_API_BASE_URL=http://192.168.0.142:5000
```
Set `backend/.env`:
```env
PUBLIC_FRONTEND_URL=http://192.168.0.142:5173
FRONTEND_URL=http://192.168.0.142:5173
```
Restart Node and Vite. Keep the phone and PC on the same Wi-Fi. If Windows Firewall blocks access, allow Node/Vite on the private network or TCP ports 5000 and 5173.

The QR contains a URL such as:
`http://192.168.0.142:5173/student/join?session=AB12CD34`

The phone never talks directly to FastAPI. The flow is:
Phone -> React -> Node -> FastAPI -> AI.

## Important environment variables

Backend:
- `MONGO_URI`
- `JWT_SECRET`
- `AI_SERVICE_URL`
- `PUBLIC_FRONTEND_URL`
- `FRONTEND_URL`

AI service:
- `GOOGLE_API_KEY`
- `AI_MODEL`
- `EMBEDDING_MODEL`
- `WHISPER_MODEL`
- `WHISPER_DEVICE`
- `WHISPER_COMPUTE_TYPE`

## AI request flow

### Notes
Audio -> Node multer -> FastAPI `/notes/generate` -> Faster-Whisper -> Gemini -> Knowledge Base creation -> PDF -> Node/MongoDB.

### Doubt solver
Student query -> Node -> FastAPI `/doubt` -> existing KB embeddings -> top-k chunks -> Gemini -> Node -> student.

### Multi-note quiz
Selected LectureNote IDs -> Node gets stored KB IDs -> FastAPI `/quiz/from-knowledge` -> retrieval from existing KBs -> Gemini -> questions -> Node stores quiz/session.

### Single PDF quiz
PDF -> Node -> FastAPI `/quiz/from-pdf` -> PDF extraction -> one-time KB creation -> retrieval -> Gemini questions -> Node stores session/questions.
