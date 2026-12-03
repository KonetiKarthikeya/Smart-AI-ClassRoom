import { Navigate, useLocation } from "react-router-dom";
import { getAuth } from "../authHelpers";
export default function RequireAuth({ role, children }) {
  const a = getAuth(role);
  const loc = useLocation();
  if (!a?.token)
    return (
      <Navigate
        to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`}
        replace
      />
    );
  if (role && a.role !== role) return <Navigate to="/login" replace />;
  return children;
}
