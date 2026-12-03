import { Routes, Route, Navigate } from "react-router-dom";
import { getAuth } from "./authHelpers";
import RequireAuth from "./components/RequireAuth";
import Login from "./pages/Login";
import StudentDashboard from "./pages/StudentDashboard";
import FacultyDashboard from "./pages/FacultyDashboard";
import StudentJoinPage from "./pages/StudentJoinPage";
import QuizView from "./pages/QuizView";
import QuizResult from "./pages/QuizResult";
import SessionDetails from "./pages/SessionDetails";
import BackgroundTaskBanner from "./components/BackgroundTaskBanner";
import StudentDoubtChat from "./pages/StudentDoubtChat";
function Home() {
  const a = getAuth();
  return (
    <Navigate
      to={
        a?.role === "student"
          ? "/student/dashboard"
          : a?.role === "faculty"
            ? "/faculty/dashboard"
            : "/login"
      }
      replace
    />
  );
}
export default function App() {
  return (
    <>
      <BackgroundTaskBanner />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route path="/faculty/login" element={<Login defaultRole="faculty" />} />
        <Route path="/student/login" element={<Login defaultRole="student" />} />
        <Route path="/student/join" element={<StudentJoinPage />} />
        <Route
          path="/student/dashboard"
          element={
            <RequireAuth role="student">
              <StudentDashboard />
            </RequireAuth>
          }
        />
        <Route
          path="/student/doubt-solver"
          element={
            <RequireAuth role="student">
              <StudentDoubtChat />
            </RequireAuth>
          }
        />
        <Route
          path="/student/quiz"
          element={
            <RequireAuth role="student">
              <QuizView />
            </RequireAuth>
          }
        />
        <Route
          path="/student/result"
          element={
            <RequireAuth role="student">
              <QuizResult />
            </RequireAuth>
          }
        />
        <Route
          path="/faculty/dashboard"
          element={
            <RequireAuth role="faculty">
              <FacultyDashboard />
            </RequireAuth>
          }
        />
        <Route
          path="/faculty/session/:sessionCode"
          element={
            <RequireAuth role="faculty">
              <SessionDetails />
            </RequireAuth>
          }
        />
        <Route path="*" element={<Home />} />
      </Routes>
    </>
  );
}
