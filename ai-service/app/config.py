import os
from pathlib import Path
from dotenv import load_dotenv


BASE = Path(__file__).resolve().parent.parent

DATA = BASE / "data"
KB = DATA / "knowledge_bases"
OUT = DATA / "output"

KB.mkdir(parents=True, exist_ok=True)
OUT.mkdir(parents=True, exist_ok=True)


# Load environment variables from ai-service/.env
load_dotenv(BASE / ".env")


GOOGLE_API_KEY = os.getenv("GOOGLE_API_KEY", "").strip()


# ---------------------------------------------------------
# Gemini model
# ---------------------------------------------------------
# Flash-Lite keeps quiz and lecture-note generation responsive without relying
# on newer SDK-only thinking controls.
AI_MODEL = "gemini-3.5-flash-lite"


# ---------------------------------------------------------
# Embeddings
# ---------------------------------------------------------
EMBEDDING_MODEL = os.getenv(
    "EMBEDDING_MODEL",
    "all-MiniLM-L6-v2"
)


# ---------------------------------------------------------
# Whisper / Speech-to-Text
# ---------------------------------------------------------
WHISPER_MODEL = os.getenv(
    "WHISPER_MODEL",
    "base"
)

WHISPER_DEVICE = os.getenv(
    "WHISPER_DEVICE",
    "cpu"
)

WHISPER_COMPUTE_TYPE = os.getenv(
    "WHISPER_COMPUTE_TYPE",
    "int8"
)
