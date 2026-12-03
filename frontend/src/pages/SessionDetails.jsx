import {
  useEffect,
  useState,
} from "react";

import {
  useNavigate,
  useParams,
} from "react-router-dom";

import {
  API_BASE,
} from "../config";

import {
  authHeaders,
} from "../authHelpers";

import { downloadQuizCsv } from "../quizCsv";

export default function SessionDetails() {
  const {
    sessionCode,
  } = useParams();

  const nav =
    useNavigate();

  const [data, setData] =
    useState(null);

  const [error, setError] =
    useState("");

  const [ending, setEnding] =
    useState(false);

  const [remaining, setRemaining] =
    useState(0);

  const [csvDownloading, setCsvDownloading] =
    useState(false);

  const [csvPromptDismissed, setCsvPromptDismissed] =
    useState(false);

  useEffect(() => {
    setCsvPromptDismissed(false);
  }, [sessionCode]);

  const downloadCsv = async () => {
    if (csvDownloading) return;

    setCsvDownloading(true);
    setError("");
    try {
      await downloadQuizCsv(sessionCode);
      setCsvPromptDismissed(true);
    } catch (downloadError) {
      setError(downloadError.message || "Could not download quiz results.");
    } finally {
      setCsvDownloading(false);
    }
  };

  /* =====================================================
     LOAD SESSION
  ===================================================== */

  const load =
    async () => {
      try {
        const response =
          await fetch(
            `${API_BASE}/api/quiz/faculty/session/${sessionCode}`,
            {
              headers:
                authHeaders(),
            },
          );

        const result =
          await response.json();

        if (!response.ok) {
          throw new Error(
            result.error ||
              "Failed to load session.",
          );
        }

        if (result.success) {
          setData(result);
          setError("");
        }
      } catch (error) {
        setError(
          error.message,
        );
      }
    };

  /* =====================================================
     POLLING
  ===================================================== */

  useEffect(() => {
    load();

    const interval =
      setInterval(
        load,
        3000,
      );

    return () =>
      clearInterval(
        interval,
      );
  }, [sessionCode]);

  /* =====================================================
     COUNTDOWN
  ===================================================== */

  useEffect(() => {
    if (
      !data?.session?.expires_at ||
      !data.session.is_active
    ) {
      setRemaining(0);
      return;
    }

    const update =
      () => {
        const value =
          Math.max(
            0,
            Math.floor(
              (
                new Date(
                  data.session
                    .expires_at,
                ).getTime() -
                Date.now()
              ) / 1000,
            ),
          );

        setRemaining(value);
      };

    update();

    const interval =
      setInterval(
        update,
        1000,
      );

    return () =>
      clearInterval(
        interval,
      );
  }, [
    data?.session?.expires_at,
    data?.session?.is_active,
  ]);

  /* =====================================================
     MANUAL END
  ===================================================== */

  const endSession =
    async () => {
      if (
        ending ||
        !data?.session?.is_active
      ) {
        return;
      }

      const confirmed =
        window.confirm(
          "End this quiz session now? All students still attempting will be auto-submitted.",
        );

      if (!confirmed) {
        return;
      }

      setEnding(true);

      try {
        const response =
          await fetch(
            `${API_BASE}/api/quiz/session/${sessionCode}/end`,
            {
              method: "POST",
              headers:
                authHeaders(),
            },
          );

        const result =
          await response.json();

        if (!response.ok) {
          throw new Error(
            result.error ||
              "Failed to end session.",
          );
        }

        await load();
      } catch (error) {
        setError(
          error.message,
        );
      } finally {
        setEnding(false);
      }
    };

  const minutes =
    Math.floor(
      remaining / 60,
    );

  const seconds =
    remaining % 60;

  return (
    <div className="dashboard-shell">
      <header className="topbar">
        <div className="brand">
          Smart AI Classroom{" "}
          <span>
            Session {sessionCode}
          </span>
        </div>

        <button
          className="btn secondary"
          onClick={() =>
            nav(
              "/faculty/dashboard",
            )
          }
        >
          Back to dashboard
        </button>
      </header>

      <main className="dashboard-content">
        {error && (
          <div className="alert error">
            {error}
          </div>
        )}

        {data?.session &&
          !data.session.is_active &&
          !csvPromptDismissed && (
            <div className="card" role="status">
              <h2>Quiz ended — export student results?</h2>
              <p className="muted">
                A CSV was saved in the project folder at{" "}
                <code>quiz_exports/quiz_{data.session.session_code}.csv</code>.
                You can also download a copy now.
              </p>
              <button
                className="btn primary"
                disabled={csvDownloading}
                onClick={downloadCsv}
              >
                {csvDownloading ? "Preparing CSV…" : "Download student CSV"}
              </button>{" "}
              <button
                className="btn secondary"
                onClick={() => setCsvPromptDismissed(true)}
              >
                Not now
              </button>
            </div>
          )}

        {!data ? (
          <div className="card">
            Loading session…
          </div>
        ) : (
          <>
            <div className="card">
              <div className="session-control">
                <div>
                  <h2>
                    Live session{" "}
                    {sessionCode}
                  </h2>

                  <p className="muted">
                    {
                      data.session
                        .source_name
                    }{" "}
                    ·{" "}
                    {
                      data.session
                        .question_count
                    }{" "}
                    questions
                  </p>

                  <p>
                    Status:{" "}
                    <b>
                      {data.session
                        .is_active
                        ? "LIVE"
                        : "ENDED"}
                    </b>
                  </p>

                  {data.session
                    .is_active ? (
                    <p>
                      Session time
                      remaining:{" "}
                      <b>
                        {minutes}:
                        {String(
                          seconds,
                        ).padStart(
                          2,
                          "0",
                        )}
                      </b>
                    </p>
                  ) : (
                    <p className="muted">
                      End reason:{" "}
                      {
                        data.session
                          .end_reason
                      }
                    </p>
                  )}
                </div>

                {data.session
                  .is_active && (
                  <button
                    className="btn danger"
                    disabled={ending}
                    onClick={
                      endSession
                    }
                  >
                    {ending
                      ? "Ending…"
                      : "End Session"}
                  </button>
                )}
              </div>
            </div>

            <div className="card session-card">
              <div>
                <h3>
                  Student QR Join
                </h3>

                <p className="muted">
                  Students can scan this
                  QR using their phone.
                </p>

                <p>
                  Session code:{" "}
                  <b>
                    {data.session
                      .session_code}
                  </b>
                </p>

                <p className="muted">
                  The QR opens the
                  student join page.
                  If the student is not
                  logged in, the login
                  page will appear first.
                </p>
              </div>

              <div className="qr-box">
                <img
                  src={
                    data.session.qr_url
                  }
                  alt="Student quiz QR"
                />

                <small>
                  Scan from phone
                </small>
              </div>
            </div>

            <div className="card table-wrap">
              <h3>
                Student Tracking
              </h3>

              <table>
                <thead>
                  <tr>
                    <th>
                      Student
                    </th>

                    <th>
                      MIS
                    </th>

                    <th>
                      Status
                    </th>

                    <th>
                      Marks
                    </th>

                    <th>
                      Warnings
                    </th>

                    <th>
                      Submission
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {data.students
                    ?.length ? (
                    data.students.map(
                      (attempt) => (
                        <tr
                          key={
                            attempt._id
                          }
                        >
                          <td>
                            {
                              attempt.student_name
                            }
                          </td>

                          <td>
                            {
                              attempt.mis
                            }
                          </td>

                          <td>
                            {
                              attempt.status
                            }
                          </td>

                          <td>
                            {
                              attempt.submitted_at
                                ? `${attempt.score}/${attempt.total}`
                                : "Attempting"
                            }
                          </td>

                          <td>
                            {
                              attempt.warning_count
                            }
                          </td>

                          <td>
                            {attempt.submitted_at
                              ? new Date(
                                  attempt.submitted_at,
                                ).toLocaleTimeString()
                              : "—"}
                          </td>
                        </tr>
                      ),
                    )
                  ) : (
                    <tr>
                      <td
                        colSpan="6"
                        className="muted center"
                      >
                        No students have
                        joined yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
