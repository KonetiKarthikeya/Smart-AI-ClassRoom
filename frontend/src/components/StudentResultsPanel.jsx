import { useEffect, useState } from "react";
import { API_BASE } from "../config";
import { authHeaders } from "../authHelpers";
export default function StudentResultsPanel() {
  const [data, setData] = useState({ results: [], summary: {} });
  const [loading, setLoading] = useState(true);
  const load = () =>
    fetch(`${API_BASE}/api/quiz/student/results`, { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setData(d);
      })
      .finally(() => setLoading(false));
  useEffect(() => {
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, []);
  if (loading) return <div className="card">Loading your quiz history…</div>;
  return (
    <section>
      <div className="section-head">
        <div>
          <h2>My Quiz Results</h2>
          <p>
            Track every quiz attempt, marks, average score and proctoring
            status.
          </p>
        </div>
      </div>
      <div className="stats-grid">
        <div className="stat">
          <b>{data.summary.attempts || 0}</b>
          <span>Attempts</span>
        </div>
        <div className="stat">
          <b>{data.summary.submitted || 0}</b>
          <span>Submitted</span>
        </div>
        <div className="stat">
          <b>{data.summary.average_percentage || 0}%</b>
          <span>Average score</span>
        </div>
      </div>
      <div className="card table-wrap">
        <table>
          <thead>
            <tr>
              <th>Quiz</th>
              <th>Session</th>
              <th>Status</th>
              <th>Marks</th>
              <th>Score</th>
              <th>Warnings</th>
              <th>Date</th>
            </tr>
          </thead>
          <tbody>
            {data.results.map((r) => (
              <tr key={r.id}>
                <td>{r.source_name}</td>
                <td>{r.session_code}</td>
                <td>{r.status}</td>
                <td>{r.submitted_at ? `${r.score}/${r.total}` : "—"}</td>
                <td>{r.submitted_at ? `${r.percentage}%` : "In progress"}</td>
                <td>
                  {r.warning_count}
                  {r.unfair_means ? " · flagged" : ""}
                </td>
                <td>
                  {r.submitted_at
                    ? new Date(r.submitted_at).toLocaleString()
                    : new Date(r.started_at).toLocaleString()}
                </td>
              </tr>
            ))}
            {!data.results.length && (
              <tr>
                <td colSpan="7" className="muted center">
                  No quizzes attempted yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
