import { useEffect, useRef, useState } from "react";

import { API_BASE } from "../config";

import { authHeaders, jsonHeaders } from "../authHelpers";
import {
  failBackgroundTask,
  finishBackgroundTask,
  startBackgroundTask,
} from "../backgroundTasks";

function numericDraft(value) {
  return String(value).replace(/\D/g, "").replace(/^0+(?=\d)/, "");
}

function normalizeInteger(value, min, max, fallback) {
  const number = Number(value);
  if (!String(value).trim() || !Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(number)));
}

export default function QuizGeneratorPanel({ onCreated }) {
  const [mode, setMode] = useState("pdf");

  const [files, setFiles] = useState([]);

  const [notes, setNotes] = useState([]);

  const [selected, setSelected] = useState([]);

  const [count, setCount] = useState(20);

  const [mcq, setMcq] = useState(70);

  const [fill, setFill] = useState(30);

  /*
   * This is now BOTH:
   *
   * 1. Student quiz timer
   * 2. Faculty live session duration
   */
  const [timer, setTimer] = useState(10);

  const [loading, setLoading] = useState(false);

  const [error, setError] = useState("");

  const [session, setSession] = useState(null);

  const input = useRef(null);

  /* =====================================================
     LOAD PREVIOUS NOTES
  ===================================================== */

  useEffect(() => {
    if (mode !== "notes") {
      return;
    }

    fetch(`${API_BASE}/api/notes/faculty`, {
      headers: authHeaders(),
    })
      .then((r) => r.json())
      .then((d) => {
        if (d.success) {
          setNotes(d.notes || []);
        }
      })
      .catch(() => {
        setError("Could not load lecture notes.");
      });
  }, [mode]);

  /* =====================================================
     GENERATE QUIZ
  ===================================================== */

  const generate = async () => {
    setError("");

    const mcqNumber = Number(mcq);

    const fillNumber = Number(fill);

    /*
     * IMPORTANT:
     * 100 + 0 is valid.
     */
    if (
      !Number.isFinite(mcqNumber) ||
      !Number.isFinite(fillNumber) ||
      mcqNumber < 0 ||
      fillNumber < 0 ||
      mcqNumber > 100 ||
      fillNumber > 100 ||
      mcqNumber + fillNumber !== 100
    ) {
      return setError("MCQ and fill-in-blank weights must total exactly 100%.");
    }

    const timerNumber = Number(timer);

    const countNumber = Number(count);

    if (!Number.isInteger(countNumber) || countNumber < 5 || countNumber > 100) {
      return setError("Question count must be between 5 and 100.");
    }

    if (!Number.isInteger(timerNumber) || timerNumber < 1 || timerNumber > 240) {
      return setError("Quiz Timer must be between 1 and 240 minutes.");
    }

    setLoading(true);
    const backgroundTaskId = startBackgroundTask(
      "quiz",
      "Quiz generation is running in the background. You can switch pages.",
    );

    try {
      let response;

      /* ===============================================
           MULTIPLE PDFs
        =============================================== */

      if (mode === "pdf") {
        if (!files.length) {
          throw new Error("Select at least one PDF first.");
        }

        const form = new FormData();

        files.forEach((file) => form.append("pdf_files", file));

        form.append("count", countNumber);

        form.append("mcq_weight", mcqNumber);

        form.append("fill_weight", fillNumber);

        form.append("timer_minutes", timerNumber);

        /*
         * No session_duration_minutes
         * is sent anymore.
         */
        response = await fetch(`${API_BASE}/api/quiz/from-pdf`, {
          method: "POST",
          headers: authHeaders(),
          body: form,
        });
      } else {

      /* ===============================================
           MULTIPLE PREVIOUS NOTES
        =============================================== */
        if (!selected.length) {
          throw new Error("Select at least one previous lecture note.");
        }

        response = await fetch(`${API_BASE}/api/quiz/from-notes`, {
          method: "POST",
          headers: jsonHeaders(),

          body: JSON.stringify({
            note_ids: selected,

            count: Number(count),

            mcq_weight: mcqNumber,

            fill_weight: fillNumber,

            timer_minutes: timerNumber,
          }),
        });
      }

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Quiz generation failed.");
      }

      setSession(data.session);
      finishBackgroundTask(backgroundTaskId, {
        message: `Quiz session ${data.session.session_code} is ready.`,
        href: `/faculty/session/${encodeURIComponent(data.session.session_code)}`,
        linkLabel: "Open quiz",
      });

      if (onCreated) {
        onCreated(data.session);
      }
    } catch (error) {
      setError(error.message);
      failBackgroundTask(backgroundTaskId, `Quiz generation failed: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  /* =====================================================
     UI
  ===================================================== */

  return (
    <section>
      <div className="section-head">
        <div>
          <h2>Quiz Generation</h2>

          <p>
            Generate a live quiz from multiple PDFs or existing lecture Knowledge
            Bases.
          </p>
        </div>
      </div>

      {error && <div className="alert error">{error}</div>}

      <div className="segmented mode">
        <button
          className={mode === "pdf" ? "active" : ""}
          onClick={() => setMode("pdf")}
        >
          Uploaded PDFs
        </button>

        <button
          className={mode === "notes" ? "active" : ""}
          onClick={() => setMode("notes")}
        >
          Multiple previous notes
        </button>
      </div>

      <div className="card">
        {mode === "pdf" ? (
          <div className="upload-box" onClick={() => input.current?.click()}>
            <div className="big-icon">PDF</div>

            <b>{files.length ? `${files.length} PDF${files.length === 1 ? "" : "s"} selected` : "Choose lecture PDFs"}</b>

            <span className="muted">
              Select up to 10 PDFs to generate one quiz from all of them.
            </span>

            {files.length > 0 && (
              <small className="muted">{files.map((file) => file.name).join(", ")}</small>
            )}

            <input
              ref={input}
              hidden
              type="file"
              accept="application/pdf"
              multiple
              onChange={(e) => setFiles(Array.from(e.target.files || []))}
            />
          </div>
        ) : (
          <div>
            <h3>Knowledge Base notes</h3>

            <p className="muted">
              These notes already have chunks and embeddings. Quiz generation
              reuses their existing Knowledge Base.
            </p>

            <div className="note-picker">
              {notes.length ? (
                notes.map((note) => (
                  <label key={note.id} className="check-row">
                    <input
                      type="checkbox"
                      checked={selected.includes(note.id)}
                      onChange={() =>
                        setSelected((previous) =>
                          previous.includes(note.id)
                            ? previous.filter((id) => id !== note.id)
                            : [...previous, note.id],
                        )
                      }
                    />

                    <span>
                      <b>{note.title}</b>

                      <small>
                        {note.topic || "Lecture"} · {note.chunk_count || 0}{" "}
                        chunks
                      </small>
                    </span>
                  </label>
                ))
              ) : (
                <p className="muted">No previous lecture notes yet.</p>
              )}
            </div>
          </div>
        )}

        <div className="grid-4">
          <label>
            Questions
            <input
              className="input"
              type="text"
              inputMode="numeric"
              maxLength={3}
              value={count}
              onChange={(e) => setCount(numericDraft(e.target.value))}
              onBlur={() => setCount(normalizeInteger(count, 5, 100, 20))}
            />
          </label>

          <label>
            MCQ %
            <input
              className="input"
              type="text"
              inputMode="numeric"
              maxLength={3}
              value={mcq}
              onChange={(e) => {
                const draft = numericDraft(e.target.value);
                setMcq(draft);
                if (draft && Number(draft) <= 100) {
                  setFill(String(100 - Number(draft)));
                }
              }}
              onBlur={() => {
                const value = normalizeInteger(mcq, 0, 100, 70);
                setMcq(String(value));
                setFill(String(100 - value));
              }}
            />
          </label>

          <label>
            Fill %
            <input
              className="input"
              type="text"
              inputMode="numeric"
              maxLength={3}
              value={fill}
              onChange={(e) => {
                const draft = numericDraft(e.target.value);
                setFill(draft);
                if (draft && Number(draft) <= 100) {
                  setMcq(String(100 - Number(draft)));
                }
              }}
              onBlur={() => {
                const value = normalizeInteger(fill, 0, 100, 30);
                setFill(String(value));
                setMcq(String(100 - value));
              }}
            />
          </label>

          <label>
            Quiz Timer (min)
            <input
              className="input"
              type="text"
              inputMode="numeric"
              maxLength={3}
              value={timer}
              onChange={(e) => setTimer(numericDraft(e.target.value))}
              onBlur={() => setTimer(normalizeInteger(timer, 1, 240, 10))}
            />
            <small className="muted">
              Also controls the live session duration.
            </small>
          </label>
        </div>

        <button
          className="btn primary full"
          disabled={loading}
          aria-busy={loading}
          onClick={generate}
        >
          {loading && <span className="quiz-generation-spinner" aria-hidden="true" />}
          {loading ? "Generating with AI…" : "Generate & Start Live Quiz"}
        </button>
        {loading && (
          <p className="quiz-generation-status" role="status" aria-live="polite">
            AI is working in the background to prepare your quiz. Keep this page open; this may take a little while.
          </p>
        )}
      </div>

      {session && (
        <div className="card session-card">
          <div>
            <span className="live-dot" />

            <b>Live quiz session</b>

            <h2>{session.session_code}</h2>

            <p className="muted">
              {session.question_count} questions · {session.timer_minutes}{" "}
              minutes live
            </p>

            <p className="muted">
              Session automatically ends when this timer expires.
            </p>
          </div>

          <div className="qr-box">
            <img src={session.qr_url} alt="Quiz QR code" />

            <small>Scan with a phone on the same Wi-Fi</small>
          </div>
        </div>
      )}
    </section>
  );
}
