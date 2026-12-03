import { useCallback, useEffect, useRef, useState } from "react";

import { useNavigate } from "react-router-dom";

import { API_BASE } from "../config";

import { authHeaders } from "../authHelpers";

export default function QuizView() {
  const nav = useNavigate();

  const attemptId = sessionStorage.getItem("attempt_id");

  const [questions, setQuestions] = useState([]);

  const [answers, setAnswers] = useState({});

  const [seconds, setSeconds] = useState(0);

  const [student, setStudent] = useState("");

  const [loading, setLoading] = useState(true);

  const [warnings, setWarnings] = useState(0);

  const [error, setError] = useState("");

  const [submitting, setSubmitting] = useState(false);

  const [submissionReason, setSubmissionReason] = useState("");

  const submitted = useRef(false);

  const timer = useRef(null);

  const saveTimer = useRef(null);

  /* =====================================================
     SAVE ANSWERS
  ===================================================== */

  const saveAnswers = useCallback(
    async (latestAnswers) => {
      if (!attemptId || submitted.current) {
        return;
      }

      try {
        await fetch(`${API_BASE}/api/quiz/answers/${attemptId}`, {
          method: "PUT",

          headers: {
            "Content-Type": "application/json",

            ...authHeaders(),
          },

          body: JSON.stringify({
            answers: latestAnswers,
          }),
        });
      } catch {
        /*
         * Do not interrupt the quiz
         * because of a temporary
         * autosave network error.
         */
      }
    },
    [attemptId],
  );

  /* =====================================================
     SUBMIT
  ===================================================== */

  const submit = useCallback(
    async (reason = "manual") => {
      if (!attemptId || submitted.current) {
        return;
      }

      submitted.current = true;

      setSubmitting(true);

      if (timer.current) {
        clearInterval(timer.current);
      }

      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
      }

      try {
        /*
         * Save latest answers before
         * submitting.
         */
        await saveAnswers(answers);

        const response = await fetch(
          `${API_BASE}/api/quiz/submit/${attemptId}`,
          {
            method: "POST",

            headers: {
              "Content-Type": "application/json",

              ...authHeaders(),
            },

            body: JSON.stringify({
              answers,
              reason,
            }),
          },
        );

        const data = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(data.error || "Submission failed.");
        }

        sessionStorage.setItem("quiz_score", data.score);

        sessionStorage.setItem("quiz_total", data.total);

        sessionStorage.setItem("quiz_percentage", data.percentage);

        sessionStorage.setItem("quiz_reason", data.submission_reason || reason);

        nav("/student/result", {
          replace: true,
        });
      } catch (error) {
        setError(error.message);

        submitted.current = false;

        setSubmitting(false);
      }
    },
    [attemptId, answers, nav, saveAnswers],
  );

  /* =====================================================
     PROCTORING
  ===================================================== */

  const warn = useCallback(
    async (reason) => {
      if (!attemptId || submitted.current) {
        return;
      }

      try {
        const response = await fetch(`${API_BASE}/api/quiz/warn/${attemptId}`, {
          method: "POST",

          headers: {
            "Content-Type": "application/json",

            ...authHeaders(),
          },

          body: JSON.stringify({
            reason,
          }),
        });

        const data = await response.json();

        if (data.success) {
          setWarnings(data.warning_count);

          if (data.auto_submit) {
            submit("proctoring");
          }
        }
      } catch {}
    },
    [attemptId, submit],
  );

  /* =====================================================
     LOAD QUIZ
  ===================================================== */

  useEffect(() => {
    if (!attemptId) {
      nav("/student/dashboard");
      return;
    }

    let ignore = false;

    const load = async () => {
      try {
        const response = await fetch(`${API_BASE}/api/quiz/take/${attemptId}`, {
          headers: authHeaders(),
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(data.error || "Quiz unavailable.");
        }

        if (ignore) {
          return;
        }

        setQuestions(data.questions || []);

        setStudent(data.attempt.student_name || "");

        setWarnings(data.attempt.warning_count || 0);

        /*
         * Restore autosaved answers.
         */
        setAnswers(data.attempt.answers || {});

        const endAt =
          new Date(data.attempt.started_at).getTime() +
          Number(
            data.attempt.timer_minutes ||
              sessionStorage.getItem("timer_minutes") ||
              10,
          ) *
            60 *
            1000;

        setSeconds(Math.max(0, Math.floor((endAt - Date.now()) / 1000)));

        setLoading(false);
      } catch (error) {
        if (!ignore) {
          setError(error.message);

          setLoading(false);
        }
      }
    };

    load();

    return () => {
      ignore = true;
    };
  }, [attemptId, nav]);

  /* =====================================================
     AUTOSAVE WHEN ANSWERS CHANGE
  ===================================================== */

  useEffect(() => {
    if (loading || !attemptId || submitted.current) {
      return;
    }

    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
    }

    saveTimer.current = setTimeout(() => {
      saveAnswers(answers);
    }, 500);

    return () => {
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
      }
    };
  }, [answers, attemptId, loading, saveAnswers]);

  /* =====================================================
     PROCTORING EVENTS
  ===================================================== */

  useEffect(() => {
    if (loading || !questions.length) {
      return;
    }

    const visibility = () => {
      if (document.hidden) {
        warn("Tab switch");
      }
    };

    const blur = () => warn("Window focus lost");

    const prevent = (event) => event.preventDefault();

    const key = (event) => {
      if (
        event.key === "F12" ||
        (event.ctrlKey &&
          event.shiftKey &&
          ["I", "J", "C"].includes(event.key.toUpperCase())) ||
        (event.ctrlKey && event.key.toLowerCase() === "u")
      ) {
        event.preventDefault();
      }
    };

    document.addEventListener("visibilitychange", visibility);

    window.addEventListener("blur", blur);

    document.addEventListener("copy", prevent);

    document.addEventListener("cut", prevent);

    document.addEventListener("paste", prevent);

    document.addEventListener("contextmenu", prevent);

    document.addEventListener("keydown", key);

    document.documentElement.requestFullscreen?.().catch(() => {});

    return () => {
      document.removeEventListener("visibilitychange", visibility);

      window.removeEventListener("blur", blur);

      document.removeEventListener("copy", prevent);

      document.removeEventListener("cut", prevent);

      document.removeEventListener("paste", prevent);

      document.removeEventListener("contextmenu", prevent);

      document.removeEventListener("keydown", key);
    };
  }, [loading, questions.length, warn]);

  /* =====================================================
     STUDENT TIMER
  ===================================================== */

  useEffect(() => {
    if (loading) {
      return;
    }

    timer.current = setInterval(() => {
      setSeconds((value) => {
        if (value <= 1) {
          submit("timeout");

          return 0;
        }

        return value - 1;
      });
    }, 1000);

    return () => {
      if (timer.current) {
        clearInterval(timer.current);
      }
    };
  }, [loading, submit]);

  /* =====================================================
     CHECK FACULTY / BACKEND SESSION STATUS
  ===================================================== */

  useEffect(() => {
    if (loading || !attemptId) {
      return;
    }

    const check = async () => {
      try {
        const response = await fetch(`${API_BASE}/api/quiz/active`, {
          headers: authHeaders(),
        });

        const data = await response.json();

        if (!data.success) {
          return;
        }

        const code = sessionStorage.getItem("session_code");

        const activeSession = data.sessions?.some(
          (session) => session.session_code === code && session.is_active,
        );

        /*
         * If backend says the session
         * disappeared, it means faculty
         * ended it or duration expired.
         */
        if (!activeSession && !submitted.current) {
          /*
           * We don't know from /active
           * whether it was manual or
           * duration expiration.
           *
           * Use session details through
           * the result returned by submit.
           */
          submit("session_ended");
        }
      } catch {}
    };

    const interval = setInterval(check, 3000);

    return () => clearInterval(interval);
  }, [loading, attemptId, submit]);

  /* =====================================================
     LOADING
  ===================================================== */

  if (loading) {
    return (
      <div className="center-page">
        <div className="card">
          <div className="loader" />

          <h2>Loading secure quiz…</h2>
        </div>
      </div>
    );
  }

  /* =====================================================
     ERROR
  ===================================================== */

  if (error) {
    return (
      <div className="center-page">
        <div className="card">
          <div className="alert error">{error}</div>

          <button
            className="btn primary"
            onClick={() => nav("/student/dashboard")}
          >
            Back
          </button>
        </div>
      </div>
    );
  }

  const minutes = Math.floor(seconds / 60);

  const remainingSeconds = seconds % 60;

  const answered = Object.values(answers).filter(Boolean).length;

  return (
    <div className="quiz-shell">
      <header className="quiz-header">
        <div>
          <span className="eyebrow">SECURE QUIZ</span>

          <h1>Live Quiz</h1>

          <p>
            {student} · {answered}/{questions.length} answered
          </p>
        </div>

        <div className="timer">
          {minutes}:{String(remainingSeconds).padStart(2, "0")}
        </div>
      </header>

      {warnings > 0 && (
        <div className="warning">
          Proctoring warnings: {warnings}/2. A second warning automatically
          submits the quiz.
        </div>
      )}

      {questions.map((question, index) => (
        <div className="card question" key={question.id}>
          <div className="q-meta">
            <b>Question {index + 1}</b>

            <span>{question.type === "mcq" ? "MCQ" : "Fill in the Blank"}</span>
          </div>

          <h3>{question.text}</h3>

          {question.type === "mcq" ? (
            question.options.map((option) => (
              <label className="option" key={option}>
                <input
                  type="radio"
                  name={question.id}
                  checked={answers[question.id] === option}
                  onChange={() => {
                    setAnswers((previous) => ({
                      ...previous,

                      [question.id]: option,
                    }));
                  }}
                />

                <span>{option}</span>
              </label>
            ))
          ) : (
            <input
              className="input"
              value={answers[question.id] || ""}
              onChange={(event) => {
                setAnswers((previous) => ({
                  ...previous,

                  [question.id]: event.target.value,
                }));
              }}
              placeholder="Type your answer"
            />
          )}
        </div>
      ))}

      <button
        className="btn primary full submit-btn"
        disabled={submitting}
        onClick={() => submit("manual")}
      >
        {submitting ? "Submitting…" : "Submit Quiz"}
      </button>
    </div>
  );
}
