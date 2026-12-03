import { useEffect, useRef, useState } from "react";
import { API_BASE } from "../config";
import { authHeaders, authToken } from "../authHelpers";
import {
  failBackgroundTask,
  finishBackgroundTask,
  startBackgroundTask,
} from "../backgroundTasks";
export default function SpeechToTextPanel() {
  const [file, setFile] = useState(null);
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  const [error, setError] = useState("");
  const input = useRef();
  const load = () =>
    fetch(`${API_BASE}/api/notes/faculty`, { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => d.success && setNotes(d.notes || []))
      .catch(() => {});
  useEffect(() => {
    load();
  }, []);
  const upload = async () => {
    if (!file) return;
    setLoading(true);
    setError("");
    const backgroundTaskId = startBackgroundTask(
      "notes",
      "Lecture notes are being generated in the background. You can switch pages.",
    );
    try {
      const fd = new FormData();
      fd.append("audio_file", file);
      fd.append("title", file.name.replace(/\.[^.]+$/, ""));
      const r = await fetch(`${API_BASE}/api/notes/upload-audio`, {
        method: "POST",
        headers: authHeaders(),
        body: fd,
      });
      const d = await r.json();
      if (!r.ok || !d.success)
        throw new Error(d.error || "Notes generation failed");
      finishBackgroundTask(backgroundTaskId, {
        message: "Lecture notes are ready and saved. Return to Notes Generation to view them.",
      });
      setFile(null);
      load();
    } catch (e) {
      setError(e.message);
      failBackgroundTask(backgroundTaskId, `Notes generation failed: ${e.message}`);
    } finally {
      setLoading(false);
    }
  };

  
  async function viewPdf(note) {
    setError("");

    const token = authToken();

    if (!token) {
      setError("Please log in again.");
      return;
    }

    const pdfWindow = window.open("about:blank", "_blank");

    try {
      const response = await fetch(
        `${API_BASE}${note.pdf_url}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(
          data.error || `Unable to open PDF (${response.status}).`
        );
      }

      const blob = await response.blob();

      if (blob.type !== "application/pdf") {
        throw new Error("The server did not return a PDF.");
      }

      const url = URL.createObjectURL(blob);

      if (pdfWindow && !pdfWindow.closed) {
        pdfWindow.location.href = url;
      } else {
        const link = document.createElement("a");
        link.href = url;
        link.download = note.pdf_filename || `${note.topic || note.title || "lecture-notes"}.pdf`;
        document.body.appendChild(link);
        link.click();
        link.remove();
      }

      setTimeout(() => URL.revokeObjectURL(url), 300000);
    } catch (err) {
      if (pdfWindow && !pdfWindow.closed) {
        pdfWindow.close();
      }

      setError(err.message || "Unable to open PDF.");
    }
  }

  async function deleteNote(note) {
    if (!window.confirm(`Delete the notes for "${note.topic || note.title || "this lecture"}"?`)) return;

    setError("");
    setDeletingId(note.id);
    try {
      const response = await fetch(`${API_BASE}/api/notes/${note.id}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) {
        throw new Error(data.error || "Failed to delete lecture notes.");
      }
      setNotes((current) => current.filter((item) => item.id !== note.id));
    } catch (err) {
      setError(err.message || "Failed to delete lecture notes.");
    } finally {
      setDeletingId("");
    }
  }

  return (
    <section>
      <div className="section-head">
        <div>
          <h2>Notes Generation</h2>
          <p>
            Upload audio or video. Video audio is extracted automatically,
            then transcribed into notes, a PDF, and a Knowledge Base. Generated
            PDFs are shared from the database with faculty and students.
          </p>
        </div>
      </div>
      {error && <div className="alert error">{error}</div>}
      <div className="card">
        <div className="upload-box" onClick={() => input.current?.click()}>
          <div className="big-icon">MIC</div>
          <b>{file ? file.name : "Choose lecture audio or video"}</b>
          <span className="muted">
            Audio: MP3, WAV, M4A, WEBM, OGG · Video: MP4, MOV, AVI, MKV, WEBM
          </span>
          <input
            ref={input}
            hidden
            type="file"
            accept="audio/*,video/*,.mp4,.mov,.avi,.mkv,.m4v,.mpeg,.mpg,.3gp"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
          />
        </div>
        <button
          className="btn primary full"
          disabled={!file || loading}
          aria-busy={loading}
          onClick={upload}
        >
          {loading && (
            <span className="quiz-generation-spinner" aria-hidden="true" />
          )}
          {loading
            ? "Extracting audio/video & generating notes…"
            : "Generate Lecture Notes + Knowledge Base"}
        </button>
        {loading && (
          <p className="quiz-generation-status" role="status" aria-live="polite">
            Your media is being processed automatically. This can take a little while for long recordings.
          </p>
        )}
      </div>
      <div className="card">
        <h3>Generated notes</h3>
        {notes.map((n) => (
          <div className="list-row" key={n.id}>
            <div>
              <b>{n.topic || n.title || "Lecture Notes"}</b>
            </div>
            <div className="button-row">
              <button type="button" className="btn notes-view-button" onClick={() => viewPdf(n)}>
                View PDF
              </button>
              <button
                type="button"
                className="btn danger notes-delete-button"
                disabled={deletingId === n.id}
                onClick={() => deleteNote(n)}
                aria-label={`Delete ${n.topic || n.title || "lecture notes"}`}
                title="Delete lecture notes"
              >
                {deletingId === n.id ? (
                  <span className="quiz-generation-spinner" aria-hidden="true" />
                ) : (
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
                    <path d="M4 7h16M10 11v6m4-6v6M6 7l1 14h10l1-14M9 7V4h6v3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </button>
            </div>
          </div>
        ))}
        {!notes.length && <p className="muted">No notes generated yet.</p>}
      </div>
    </section>
  );
}
