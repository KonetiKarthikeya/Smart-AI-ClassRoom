import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { API_BASE } from "../config";
import { authHeaders, clearAuth, getAuth } from "../authHelpers";
import QuizGeneratorPanel from "../components/QuizGeneratorPanel";
import SpeechToTextPanel from "../components/SpeechToTextPanel";
import FacultyTrackingPanel from "../components/FacultyTrackingPanel";
export default function FacultyDashboard() {
  const [tab, setTab] = useState("quiz");
  const [active, setActive] = useState([]);
  const nav = useNavigate();
  const auth = getAuth("faculty");
  const load = () =>
    fetch(`${API_BASE}/api/quiz/active`, { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => d.success && setActive(d.sessions || []))
      .catch(() => {});
  useEffect(() => {
    load();
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, []);
  const logout = () => {
    clearAuth("faculty");
    nav("/faculty/login");
  };
  return (
    <div className="dashboard-shell">
      <header className="topbar">
        <div className="brand">
          Smart AI Classroom <span>Faculty</span>
        </div>
        <div className="top-user">
          <b>{auth?.name}</b>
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
          Quiz Generation
        </button>
        <button
          className={tab === "notes" ? "active" : ""}
          onClick={() => setTab("notes")}
        >
          Notes Generation
        </button>
        <button
          className={tab === "tracking" ? "active" : ""}
          onClick={() => setTab("tracking")}
        >
          Student Tracking
        </button>
      </nav>
      {active.length > 0 && (
        <div className="persistent-bar">
          <b>● Live session(s):</b>
          {active.map((s) => (
            <button
              key={s.id}
              onClick={() => {
                setTab("tracking");
                nav(`/faculty/session/${s.session_code}`);
              }}
            >
              {s.session_code} · {s.joined_count} joined · {s.submitted_count}{" "}
              submitted
            </button>
          ))}
        </div>
      )}
      <main className="dashboard-content">
        <div className="faculty-tab-panel" hidden={tab !== "quiz"}>
          <QuizGeneratorPanel onCreated={load} />
        </div>
        <div className="faculty-tab-panel" hidden={tab !== "notes"}>
          <SpeechToTextPanel />
        </div>
        {tab === "tracking" && <FacultyTrackingPanel />}
      </main>
    </div>
  );
}
