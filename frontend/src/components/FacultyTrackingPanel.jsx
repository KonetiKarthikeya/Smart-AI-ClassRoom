import { useEffect, useRef, useState } from "react";

import { API_BASE } from "../config";

import { authHeaders } from "../authHelpers";
import { downloadQuizCsv } from "../quizCsv";

export default function FacultyTrackingPanel() {
  const [data, setData] = useState({
    active_sessions: [],
    students: [],
  });

  const [selected, setSelected] = useState("");

  const [details, setDetails] = useState(null);

  const [error, setError] = useState("");

  const [ending, setEnding] = useState(false);

  const [csvDownloading, setCsvDownloading] = useState(false);

  const [csvDismissedFor, setCsvDismissedFor] = useState("");

  const [csvPromptSession, setCsvPromptSession] = useState(null);

  const previousSessionStates = useRef(new Map());

  const promptedSessions = useRef(new Set());

  /* =======================================================
     LOAD FACULTY DASHBOARD
  ======================================================= */

  const load = async () => {
    try {
      const response = await fetch(`${API_BASE}/api/quiz/faculty/dashboard`, {
        headers: authHeaders(),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Could not load tracking data.");
      }

      if (result.success) {
        setData(result);

        for (const session of result.sessions || []) {
          const wasActive = previousSessionStates.current.get(
            session.session_code,
          );
          if (
            wasActive === true &&
            !session.is_active &&
            !promptedSessions.current.has(session.session_code)
          ) {
            promptedSessions.current.add(session.session_code);
            setCsvPromptSession((current) => current || session);
          }
          previousSessionStates.current.set(
            session.session_code,
            session.is_active,
          );
        }

        const selectableSessions = result.active_sessions?.length
          ? result.active_sessions
          : (result.sessions || []).filter((session) => !session.is_active);

        if (selectableSessions.length) {
          setSelected((current) => current || selectableSessions[0].session_code);
        }

        /*
         * If the selected session
         * automatically expired, keep the
         * selected code so faculty can
         * still inspect its final results.
         */
        if (selected && result.active_sessions?.length === 0) {
          setDetails((previous) => previous);
        }
      }
    } catch (error) {
      setError(error.message || "Could not load tracking data.");
    }
  };

  useEffect(() => {
    load();

    const timer = setInterval(load, 4000);

    return () => clearInterval(timer);
  }, []);

  /* =======================================================
     LOAD SELECTED SESSION
  ======================================================= */

  useEffect(() => {
    if (!selected) {
      return;
    }

    const loadDetails = async () => {
      try {
        const response = await fetch(
          `${API_BASE}/api/quiz/faculty/session/${selected}`,
          {
            headers: authHeaders(),
          },
        );

        const result = await response.json();

        if (result.success) {
          setDetails(result);
        }
      } catch {}
    };

    loadDetails();

    const timer = setInterval(loadDetails, 3000);

    return () => clearInterval(timer);
  }, [selected]);

  /* =======================================================
     MANUAL END
  ======================================================= */

  const endSession = async () => {
    if (!selected) {
      return;
    }

    const confirmed = window.confirm(
      `End quiz ${selected}?\n\nPending students will be automatically submitted.`,
    );

    if (!confirmed) {
      return;
    }

    setEnding(true);
    setError("");

    try {
      const response = await fetch(
        `${API_BASE}/api/quiz/session/${selected}/end`,
        {
          method: "POST",

          headers: authHeaders(),
        },
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to end session.");
      }

      await load();

      /*
       * Refresh final session
       * details immediately.
       */
      const detailResponse = await fetch(
        `${API_BASE}/api/quiz/faculty/session/${selected}`,
        {
          headers: authHeaders(),
        },
      );

      const detailResult = await detailResponse.json();

      if (detailResult.success) {
        setDetails(detailResult);
      }
    } catch (error) {
      setError(error.message || "Failed to end session.");
    } finally {
      setEnding(false);
    }
  };

  /* =======================================================
     SELECTED SESSION
  ======================================================= */

  const selectedSession =
    data.sessions?.find((session) => session.session_code === selected) ||
    details?.session ||
    null;

  /* =======================================================
     COUNTDOWN
  ======================================================= */

  const [remaining, setRemaining] = useState(0);

  useEffect(() => {
    if (!selectedSession?.is_active || !selectedSession?.expires_at) {
      setRemaining(0);
      return;
    }

    const calculate = () => {
      const value = Math.max(
        0,
        new Date(selectedSession.expires_at).getTime() - Date.now(),
      );

      setRemaining(Math.floor(value / 1000));
    };

    calculate();

    const timer = setInterval(calculate, 1000);

    return () => clearInterval(timer);
  }, [selectedSession?.expires_at, selectedSession?.is_active]);

  const minutes = Math.floor(remaining / 60);

  const seconds = remaining % 60;

  const activeSessions = data.active_sessions || [];
  const completedSessions = (data.sessions || []).filter(
    (session) => !session.is_active,
  );

  const exportPromptSession =
    csvPromptSession ||
    (selectedSession &&
    !selectedSession.is_active &&
    csvDismissedFor !== selectedSession.session_code
      ? selectedSession
      : null);

  const downloadCsvForSession = async (sessionCode) => {
    if (!sessionCode || csvDownloading) return;

    setCsvDownloading(true);
    setError("");
    try {
      await downloadQuizCsv(sessionCode);
      setCsvDismissedFor(sessionCode);
      setCsvPromptSession((current) =>
        current?.session_code === sessionCode ? null : current,
      );
    } catch (downloadError) {
      setError(downloadError.message || "Could not download quiz results.");
    } finally {
      setCsvDownloading(false);
    }
  };

  const downloadSelectedCsv = () =>
    downloadCsvForSession(
      (csvPromptSession || selectedSession)?.session_code,
    );

  /* =======================================================
     UI
  ======================================================= */

  return (
    <section>
      <div className="section-head">
        <div>
          <h2>Student Tracking</h2>

          <p>
            Live students, attempts, marks, average score and proctoring status.
          </p>
        </div>
      </div>

      {error && <div className="alert error">{error}</div>}

      <div className="live-session-grid">
        {activeSessions.length ? (
          activeSessions.map((session) => (
            <button
              key={session.id}
              className={`live-session ${
                selected === session.session_code ? "selected" : ""
              }`}
              onClick={() => setSelected(session.session_code)}
            >
              <span className="live-dot" />

              <b>{session.session_code}</b>

              <span>
                {session.joined_count} joined · {session.submitted_count} submitted
              </span>
            </button>
          ))
        ) : (
          <div className="card muted">
            No live quiz sessions.
          </div>
        )}
      </div>

      {completedSessions.length > 0 && (
        <div className="card table-wrap">
          <h3>Completed quizzes</h3>
          {completedSessions.map((session) => (
            <div className="list-row" key={session.id}>
              <div>
                <b>{session.source_name || "Quiz"}</b>
                <small>
                  Session {session.session_code} · {session.end_reason || "completed"}
                  {session.ended_at
                    ? ` · ${new Date(session.ended_at).toLocaleString()}`
                    : ""}
                </small>
              </div>
              <button
                type="button"
                className="btn secondary csv-download-icon"
                aria-label={`Download CSV for ${session.source_name || "quiz"} (${session.session_code})`}
                title="Download student results CSV"
                disabled={csvDownloading}
                onClick={() => downloadCsvForSession(session.session_code)}
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  width="19"
                  height="19"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 3v12m0 0 5-5m-5 5-5-5" />
                  <path d="M5 21h14" />
                </svg>
              </button>
            </div>
          ))}
        </div>
      )}

      {selected && (
        <div className="card session-control">
          <div>
            <h3>Last Quiz Details</h3>
            <b>Session {selected}</b>

            {selectedSession && (
              <>
                <div className="muted">
                  {selectedSession.question_count} questions ·{" "}
                  {selectedSession.timer_minutes} min/student
                </div>

                <div className="muted">
                  Session duration: {selectedSession.session_duration_minutes}{" "}
                  min
                </div>

                {selectedSession.is_active ? (
                  <div>
                    <b>
                      Ends in {minutes}:{String(seconds).padStart(2, "0")}
                    </b>
                  </div>
                ) : (
                  <div>
                    <b>Session ended</b>

                    <span className="muted">
                      {" "}
                      · {selectedSession.end_reason || "unknown"}
                    </span>
                  </div>
                )}
              </>
            )}
          </div>

          {selectedSession?.is_active && (
            <button
              className="btn danger"
              disabled={ending}
              onClick={endSession}
            >
              {ending ? "Ending…" : "End Session"}
            </button>
          )}
        </div>
      )}

      {exportPromptSession && (
          <div className="card" role="status">
            <h3>Quiz ended — export student results?</h3>
            <p className="muted">
              A CSV was saved in the project folder at{" "}
              <code>quiz_exports/quiz_{exportPromptSession.session_code}.csv</code>.
              You can also download a copy now.
            </p>
            <button
              className="btn primary"
              disabled={csvDownloading}
              onClick={downloadSelectedCsv}
            >
              {csvDownloading ? "Preparing CSV…" : "Download student CSV"}
            </button>{" "}
            <button
              className="btn secondary"
              onClick={() => {
                setCsvDismissedFor(exportPromptSession.session_code);
                setCsvPromptSession(null);
              }}
            >
              Not now
            </button>
          </div>
        )}

      <div className="card table-wrap">
        <h3>Student Details</h3>
        <table>
          <thead>
            <tr>
              <th>Student</th>

              <th>MIS</th>

              <th>Online</th>

              <th>Attempts</th>

              <th>Submitted</th>

              <th>Avg %</th>

              <th>Latest activity</th>
            </tr>
          </thead>

          <tbody>
            {data.students.map((student) => (
              <tr key={student.student_id}>
                <td>
                  <b>{student.name}</b>
                </td>

                <td>{student.mis}</td>

                <td>
                  <span className={student.online ? "status online" : "status"}>
                    {student.online ? "Online" : "Offline"}
                  </span>
                </td>

                <td>{student.attempts}</td>

                <td>{student.submitted}</td>

                <td>{student.avg_percentage}%</td>

                <td>
                  {student.last_activity
                    ? new Date(student.last_activity).toLocaleString()
                    : "—"}
                </td>
              </tr>
            ))}

            {!data.students.length && (
              <tr>
                <td colSpan="7" className="muted center">
                  No student tracking data yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
