import { useEffect, useRef, useState } from "react";

import { useNavigate, useSearchParams } from "react-router-dom";

import { API_BASE } from "../config";

import { saveAuth } from "../authHelpers";

export default function Login({ defaultRole = null }) {
  const nav = useNavigate();

  const [params, setParams] = useSearchParams();

  const next = params.get("next");

  const session = params.get("session");

  const requestedRole = params.get("role");
  const nextPath = params.get("next") || "";
  const rememberedRole = sessionStorage.getItem("smart_classroom_login_role");
  const initialRole = session
    ? "student"
    : requestedRole === "faculty" || requestedRole === "student"
      ? requestedRole
      : nextPath.startsWith("/faculty")
        ? "faculty"
        : nextPath.startsWith("/student")
          ? "student"
          : defaultRole
            ? defaultRole
          : rememberedRole === "faculty" || rememberedRole === "student"
            ? rememberedRole
            : "student";

  const [role, setRole] = useState(initialRole);

  const [mode, setMode] = useState("login");

  const [form, setForm] = useState({
    name: "",
    identifier: "",
    password: "",
  });

  const [error, setError] = useState("");

  const [loading, setLoading] = useState(false);

  const [showPassword, setShowPassword] = useState(false);

  const submitInProgress = useRef(false);

  useEffect(() => {
    sessionStorage.setItem("smart_classroom_login_role", role);
  }, [role]);

  const chooseRole = (nextRole) => {
    setRole(nextRole);
    setMode("login");
    setError("");
    setParams((current) => {
      const updated = new URLSearchParams(current);
      updated.set("role", nextRole);
      return updated;
    }, { replace: true });
  };

  const field = role === "student" ? "mis" : "faculty_code";

  const submit = async (event) => {
    event.preventDefault();

    if (submitInProgress.current) return;

    setError("");

    /* =================================================
         STUDENT MIS VALIDATION
      ================================================= */

    if (role === "student" && !/^\d{9}$/.test(form.identifier)) {
      return setError("Student MIS must be exactly 9 numeric digits.");
    }

    if (mode === "register" && !form.name.trim()) {
      return setError("Name is required.");
    }

    submitInProgress.current = true;
    setLoading(true);

    try {
      const body =
        mode === "register"
          ? {
              name: form.name.trim(),

              [field]: form.identifier.trim(),

              password: form.password,
            }
          : {
              [field]: form.identifier.trim(),

              password: form.password,
            };

      const response = await fetch(`${API_BASE}/api/auth/${role}/${mode}`, {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
        },

        body: JSON.stringify(body),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Authentication failed.");
      }

      const authenticatedRole =
        data.role === "faculty" || data.role === "student" ? data.role : role;

      saveAuth({
        token: data.token,

        role: data.role,

        userId: data.user_id,

        name: data.name,

        mis: data.mis,

        faculty_code: data.faculty_code,
      });

      /*
       * QR login flow:
       *
       * Phone scans QR
       *      ↓
       * /student/join?session=ABC
       *      ↓
       * /login?session=ABC
       *      ↓
       * login
       *      ↓
       * /student/join?session=ABC
       */
      if (session && authenticatedRole === "student") {
        nav(`/student/join?session=${encodeURIComponent(session)}`, {
          replace: true,
        });

        return;
      }

      if (next) {
        nav(next);
        return;
      }

      nav(
        authenticatedRole === "faculty"
          ? "/faculty/dashboard"
          : "/student/dashboard",
        { replace: true },
      );
    } catch (error) {
      setError(error.message);
    } finally {
      submitInProgress.current = false;
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="brand-mark">SA</div>

        <h1>Smart AI Classroom</h1>

        <p className="muted">
          {session
            ? "Login to continue to the scanned quiz."
            : "A clean classroom platform for quizzes, notes and AI assistance."}
        </p>

        <div className="segmented">
          <button
            type="button"
            className={role === "student" ? "active" : ""}
            onClick={() => chooseRole("student")}
          >
            Student
          </button>

          <button
            type="button"
            className={role === "faculty" ? "active" : ""}
            onClick={() => chooseRole("faculty")}
          >
            Faculty
          </button>
        </div>

        {error && <div className="alert error">{error}</div>}

        <form onSubmit={submit} className="form-stack">
          {mode === "register" && (
            <label>
              Full name
              <input
                className="input"
                value={form.name}
                onChange={(e) =>
                  setForm({
                    ...form,
                    name: e.target.value,
                  })
                }
                required
              />
            </label>
          )}

          <label>
            {role === "student" ? "MIS (exactly 9 digits)" : "Faculty ID"}

            <input
              className="input"
              inputMode={role === "student" ? "numeric" : undefined}
              maxLength={role === "student" ? 9 : 40}
              value={form.identifier}
              onChange={(e) =>
                setForm({
                  ...form,

                  identifier:
                    role === "student"
                      ? e.target.value.replace(/\D/g, "")
                      : e.target.value,
                })
              }
              required
            />
          </label>

          <div className="password-field-group">
            <label htmlFor="auth-password">Password</label>
            <div className="password-field">
              <input
                id="auth-password"
                className="input"
                type={showPassword ? "text" : "password"}
                minLength="6"
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                value={form.password}
                onChange={(e) =>
                  setForm({
                    ...form,
                    password: e.target.value,
                  })
                }
                required
              />
              <button
                className="password-visibility-toggle"
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                title={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((visible) => !visible)}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                  {showPassword ? (
                    <>
                      <path d="M3 3l18 18" />
                      <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
                      <path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c5.2 0 8.8 4.8 9.5 6-.3.5-1.2 1.8-2.7 3" />
                      <path d="M6.2 6.2C3.9 7.7 2.7 9.6 2.5 11c.7 1.2 4.3 6 9.5 6 1 0 2-.2 2.8-.5" />
                    </>
                  ) : (
                    <>
                      <path d="M2.5 12s3.3-6 9.5-6 9.5 6 9.5 6-3.3 6-9.5 6-9.5-6-9.5-6Z" />
                      <circle cx="12" cy="12" r="2.5" />
                    </>
                  )}
                </svg>
              </button>
            </div>
          </div>

          <button type="submit" className="btn primary full" disabled={loading}>
            {loading
              ? "Please wait…"
              : mode === "login"
                ? "Login"
                : "Create account"}
          </button>
        </form>

        <button
          className="text-button"
          onClick={() => {
            setMode(mode === "login" ? "register" : "login");

            setError("");
          }}
        >
          {mode === "login"
            ? "New student/faculty? Create account"
            : "Already registered? Login"}
        </button>
      </div>
    </div>
  );
}
