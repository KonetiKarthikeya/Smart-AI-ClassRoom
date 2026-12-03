import { useEffect, useState } from "react";

import { useNavigate, useSearchParams } from "react-router-dom";

import { getAuth, authHeaders } from "../authHelpers";

import { API_BASE } from "../config";

export default function StudentJoinPage() {
  const [params] = useSearchParams();

  const code = (params.get("session") || "").trim().toUpperCase();

  const nav = useNavigate();

  const [error, setError] = useState("");

  const [loading, setLoading] = useState(true);

  useEffect(() => {
    /*
     * QR can be scanned by a student
     * who is not logged in.
     *
     * Preserve the session code.
     */
    if (!getAuth("student")?.token) {
      nav(`/login?session=${encodeURIComponent(code)}`, {
        replace: true,
      });

      return;
    }

    if (!code) {
      setError("No quiz session code was found in the QR code.");

      setLoading(false);

      return;
    }

    let ignore = false;

    const join = async () => {
      try {
        const response = await fetch(`${API_BASE}/api/quiz/join`, {
          method: "POST",

          headers: {
            "Content-Type": "application/json",

            ...authHeaders(),
          },

          body: JSON.stringify({
            session_code: code,
          }),
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(data.error || "Could not join quiz.");
        }

        if (ignore) {
          return;
        }

        sessionStorage.setItem("attempt_id", data.attempt_id);

        sessionStorage.setItem("session_code", data.session_code);

        sessionStorage.setItem("timer_minutes", data.timer_minutes);

        sessionStorage.setItem("quiz_expires_at", data.expires_at || "");

        nav("/student/quiz", {
          replace: true,
        });
      } catch (error) {
        if (!ignore) {
          setError(error.message);

          setLoading(false);
        }
      }
    };

    join();

    return () => {
      ignore = true;
    };
  }, [code, nav]);

  return (
    <div className="center-page">
      <div className="card narrow">
        {loading ? (
          <>
            <div className="loader" />

            <h2>Joining quiz…</h2>

            <p className="muted">Session {code}</p>
          </>
        ) : (
          <>
            <h2>Could not join quiz</h2>

            <div className="alert error">{error}</div>

            <button
              className="btn primary"
              onClick={() => nav("/student/dashboard")}
            >
              Go to dashboard
            </button>
          </>
        )}
      </div>
    </div>
  );
}
