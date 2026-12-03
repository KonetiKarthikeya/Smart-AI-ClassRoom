import { API_BASE } from "./config";
import { authHeaders } from "./authHelpers";

export async function downloadQuizCsv(sessionCode) {
  const response = await fetch(
    `${API_BASE}/api/quiz/faculty/session/${encodeURIComponent(sessionCode)}/export.csv`,
    { headers: authHeaders() },
  );

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || "Could not download quiz results.");
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `quiz_${sessionCode}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
