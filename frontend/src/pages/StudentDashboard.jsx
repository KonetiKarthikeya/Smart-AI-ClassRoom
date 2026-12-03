import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { API_BASE } from "../config";
import { authHeaders, clearAuth, getAuth } from "../authHelpers";
import QuizJoinPanel from "../components/QuizJoinPanel";
import StudentResultsPanel from "../components/StudentResultsPanel";
import LectureNotesPanel from "../components/LectureNotesPanel";
export default function StudentDashboard() {
  const [tab, setTab] = useState("quiz");
  const nav = useNavigate();
  const auth = getAuth("student");
  useEffect(() => {
    const heartbeat = () =>
      fetch(`${API_BASE}/api/dashboard/heartbeat`, {
        method: "POST",
        headers: authHeaders(),
      }).catch(() => {});
    heartbeat();
    const t = setInterval(heartbeat, 30000);
    return () => clearInterval(t);
  }, []);
  const logout = () => {
    clearAuth("student");
    nav("/student/login");
  };
  return (
    <div className="dashboard-shell">
      <header className="topbar">
        <div className="brand">
          Smart AI Classroom <span>Student</span>
        </div>
        <div className="top-user">
          <b>{auth?.name}</b>
          <span className="mis-chip">MIS {auth?.mis}</span>
          <button className="btn secondary" onClick={logout}>
            Logout
          </button>
        </div>
      </header>
      <nav className="tabs">
        <button
          className={tab === "quiz" ? "active" : ""}
          onClick={() => setTab("quiz")}
        >
          Join Quiz
        </button>
        <button
          className={tab === "results" ? "active" : ""}
          onClick={() => setTab("results")}
        >
          My Results
        </button>
        <button
          className={tab === "doubts" ? "active" : ""}
          onClick={() => nav("/student/doubt-solver")}
        >
          AI Doubt Solver
        </button>
        <button
          className={tab === "notes" ? "active" : ""}
          onClick={() => setTab("notes")}
        >
          Lecture Notes
        </button>
      </nav>
      <main className="dashboard-content">
        {tab === "quiz" && <QuizJoinPanel />}
        {tab === "results" && <StudentResultsPanel />}
        {tab === "notes" && <LectureNotesPanel />}
      </main>
    </div>
  );
}
