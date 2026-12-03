import { useEffect, useState } from "react";

import { useNavigate } from "react-router-dom";

import { API_BASE } from "../config";

import { authHeaders } from "../authHelpers";

export default function QuizJoinPanel() {
  const [code, setCode] = useState("");

  const [active, setActive] = useState([]);

  const [error, setError] = useState("");

  const nav = useNavigate();

  /* =====================================================
     LOAD ACTIVE QUIZZES
  ===================================================== */

  const load = async () => {
    try {
      const response = await fetch(`${API_BASE}/api/quiz/active`, {
        headers: authHeaders(),
      });

      const data = await response.json();

      if (data.success) {
        setActive(data.sessions || []);
      }
    } catch {}
  };

  useEffect(() => {
    load();

    const interval = setInterval(load, 3000);

    return () => clearInterval(interval);
  }, []);

  /* =====================================================
     JOIN BY SESSION CODE
  ===================================================== */

  const join = async (selectedCode) => {
    setError("");

    const sessionCode = (selectedCode || code).trim().toUpperCase();

    if (!sessionCode) {
      return setError("Enter a session code.");
    }

    try {
      const response = await fetch(`${API_BASE}/api/quiz/join`, {
        method: "POST",

        headers: {
          "Content-Type": "application/json",

          ...authHeaders(),
        },

        body: JSON.stringify({
          session_code: sessionCode,
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Could not join quiz.");
      }

      sessionStorage.setItem("attempt_id", data.attempt_id);

      sessionStorage.setItem("session_code", data.session_code);

      sessionStorage.setItem("timer_minutes", data.timer_minutes);

      sessionStorage.setItem("quiz_expires_at", data.expires_at || "");

      nav("/student/quiz");
    } catch (error) {
      setError(error.message);
    }
  };

  return (
    <section>
      <div className="section-head">
        <div>
          <h2>Join Quiz</h2>

          <p>
            Join using a session code or scan the QR displayed by the faculty.
          </p>
        </div>
      </div>

      {error && <div className="alert error">{error}</div>}

      <div className="card join-box">
        <div>
          <label>
            Session code
            <input
              className="input code-input"
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              placeholder="AB12CD34"
            />
          </label>

          <button
            className="btn primary"
            onClick={() => join(code)}
            disabled={!code.trim()}
          >
            Join with code
          </button>
        </div>

        <div className="divider">OR</div>

        <div className="scan-note">
          <b>📱 Scan Faculty QR</b>

          <span>
            Use your phone camera to scan the QR displayed by the faculty.
          </span>

          <span>
            Your phone and the faculty computer must be on the same Wi-Fi
            network.
          </span>
        </div>
      </div>

      <div className="section-head">
        <div>
          <h3>Live quizzes</h3>

          <p>Active faculty quiz sessions appear here.</p>
        </div>
      </div>

      <div className="live-grid">
        {active.map((session) => (
          <div className="card live-card" key={session.id}>
            <div>
              <span className="live-dot" />

              <b>{session.session_code}</b>

              <h3>{session.source_name}</h3>

              <p className="muted">
                {session.question_count} questions · {session.timer_minutes} min
              </p>

              <button
                className="btn primary"
                onClick={() => join(session.session_code)}
              >
                Join this quiz
              </button>
            </div>

            <div className="qr-box small">
              <img
                src={session.qr_url}
                alt={`QR for ${session.session_code}`}
              />

              <small>Scan with phone</small>
            </div>
          </div>
        ))}

        {!active.length && (
          <div className="card muted">No active quizzes right now.</div>
        )}
      </div>
    </section>
  );
}
