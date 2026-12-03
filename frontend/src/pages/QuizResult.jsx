import { useNavigate } from "react-router-dom";
import { getAuth } from "../authHelpers";
export default function QuizResult() {
  const nav = useNavigate();
  const score = sessionStorage.getItem("quiz_score") || "0";
  const total = sessionStorage.getItem("quiz_total") || "0";
  const pct = sessionStorage.getItem("quiz_percentage") || "0";
  const reason = sessionStorage.getItem("quiz_reason") || "manual";
  const auth = getAuth("student");
  return (
    <div className="center-page">
      <div className="card result-card">
        <div className="result-circle">{pct}%</div>
        <h1>Quiz submitted</h1>
        <p>
          {auth?.name}, your score is{" "}
          <b>
            {score}/{total}
          </b>
          .
        </p>
        <p className="muted">Submission: {reason.replace("_", " ")}</p>
        <div className="result-actions">
          <button
            className="btn primary"
            onClick={() => nav("/student/dashboard")}
          >
            View My Results
          </button>
        </div>
      </div>
    </div>
  );
}
