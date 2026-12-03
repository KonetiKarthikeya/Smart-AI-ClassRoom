// import { useEffect, useState } from "react";
// import { API_BASE } from "../config";
// import { authHeaders } from "../authHelpers";
// export default function LectureNotesPanel() {
//   const [notes, setNotes] = useState([]);
//   useEffect(() => {
//     fetch(`${API_BASE}/api/notes/student`, { headers: authHeaders() })
//       .then((r) => r.json())
//       .then((d) => d.success && setNotes(d.notes || []));
//   }, []);
//   return (
//     <section>
//       <div className="section-head">
//         <div>
//           <h2>Lecture Notes</h2>
//           <p>AI-generated notes shared from faculty lectures.</p>
//         </div>
//       </div>
//       <div className="card">
//         {notes.map((n) => (
//           <div className="list-row" key={n.id}>
//             <div>
//               <b>{n.title}</b>
//               <small>
//                 {n.topic || "Lecture"} · {n.faculty_name} · {n.chunk_count || 0}{" "}
//                 KB chunks
//               </small>
//             </div>
//          <button
//   className="btn secondary"
//   onClick={() => {
//     if (!n.pdf_base64) {
//       alert("PDF data not found. Generate the notes again.");
//       return;
//     }

//     const binary = atob(n.pdf_base64);
//     const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
//     const blob = new Blob([bytes], { type: "application/pdf" });
//     const url = URL.createObjectURL(blob);

//     window.open(url, "_blank");
//     setTimeout(() => URL.revokeObjectURL(url), 60000);
//   }}
// >
//   View PDF
// </button>
//           </div>
//         ))}
//         {!notes.length && (
//           <p className="muted">No lecture notes available yet.</p>
//         )}
//       </div>
//     </section>
//   );
// }



import { useEffect, useState } from "react";
import { API_BASE } from "../config";
import { authHeaders, authToken } from "../authHelpers";

export default function LectureNotesPanel() {
  const [notes, setNotes] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [openingId, setOpeningId] = useState("");
  const [openFolders, setOpenFolders] = useState(() => new Set());

  useEffect(() => {
    const controller = new AbortController();

    async function loadNotes() {
      setLoading(true);
      setError("");

      try {
        const token = authToken();

        if (!token) {
          throw new Error("Login session missing. Please log in again.");
        }

        const response = await fetch(
          `${API_BASE}/api/notes/student`,
          {
            headers: authHeaders(),
            signal: controller.signal,
          }
        );

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(
            data.error || `Failed to load notes (${response.status}).`
          );
        }

        setNotes(data.notes || []);
      } catch (err) {
        if (err.name !== "AbortError") {
          setError(err.message || "Failed to load lecture notes.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadNotes();

    return () => controller.abort();
  }, []);

  async function viewPdf(note) {
    setError("");

    const token = authToken();

    if (!token) {
      setError("Login session missing. Please log in again.");
      return;
    }

    const pdfWindow = window.open("about:blank", "_blank");
    setOpeningId(note.id);

    try {
      const response = await fetch(
        `${API_BASE}${note.pdf_url}`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));

        throw new Error(
          data.error || `Unable to open PDF (${response.status}).`
        );
      }

      const contentType =
        response.headers.get("content-type") || "";

      if (!contentType.toLowerCase().includes("application/pdf")) {
        throw new Error(
          `Expected a PDF but received ${contentType || "unknown content type"}.`
        );
      }

      const blob = await response.blob();

      if (!blob.size) {
        throw new Error("The PDF file is empty.");
      }

      const pdfUrl = URL.createObjectURL(blob);

      if (pdfWindow && !pdfWindow.closed) {
        pdfWindow.location.replace(pdfUrl);
      } else {
        const link = document.createElement("a");
        link.href = pdfUrl;
        link.download =
          note.pdf_filename || `${note.topic || note.title || "lecture-notes"}.pdf`;

        document.body.appendChild(link);
        link.click();
        link.remove();
      }

      window.setTimeout(
        () => URL.revokeObjectURL(pdfUrl),
        5 * 60 * 1000
      );
    } catch (err) {
      if (pdfWindow && !pdfWindow.closed) {
        pdfWindow.close();
      }

      setError(err.message || "Unable to open PDF.");
    } finally {
      setOpeningId("");
    }
  }

  const facultyFolders = Object.values(
    notes.reduce((groups, note) => {
      const facultyId = note.faculty_id?._id || note.faculty_id || note.faculty_name || "faculty";
      const key = String(facultyId);
      if (!groups[key]) {
        groups[key] = {
          id: key,
          name: note.faculty_name || note.faculty_id?.name || "Faculty",
          notes: [],
        };
      }
      groups[key].notes.push(note);
      return groups;
    }, {}),
  );

  function toggleFolder(folderId) {
    setOpenFolders((current) => {
      const next = new Set(current);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
  }

  return (
    <section>
      <div className="section-head">
        <div>
          <h2>Lecture Notes</h2>
          <p>AI-generated notes shared from faculty lectures.</p>
        </div>
      </div>

      <div className="card">
        {error && <p className="error">{error}</p>}

        {loading && (
          <p className="muted">Loading lecture notes...</p>
        )}

        {!loading && facultyFolders.map((folder) => (
          <div className="faculty-pdf-folder" key={folder.id}>
            <button
              type="button"
              className="faculty-pdf-folder-button"
              aria-expanded={openFolders.has(folder.id)}
              onClick={() => toggleFolder(folder.id)}
            >
              <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">
                <path d="M3.5 6.5h6l2 2H20a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5h-16A1.5 1.5 0 0 1 2.5 18V8a1.5 1.5 0 0 1 1-1.5Z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
              </svg>
              <span>
                <strong>{folder.name}’s PDFs</strong>
                <small>{folder.notes.length} {folder.notes.length === 1 ? "PDF" : "PDFs"}</small>
              </span>
              <span className="faculty-pdf-folder-chevron" aria-hidden="true">
                {openFolders.has(folder.id) ? "−" : "+"}
              </span>
            </button>
            {openFolders.has(folder.id) && (
              <div className="faculty-pdf-folder-content">
                {folder.notes.map((note) => (
                  <div className="list-row" key={note.id}>
                    <div>
                      <b>{note.topic || note.title || "Lecture Notes"}</b>
                    </div>
                    <div className="button-row">
                      <button
                        type="button"
                        className="btn notes-view-button"
                        disabled={openingId === note.id}
                        onClick={() => viewPdf(note)}
                      >
                        {openingId === note.id ? "Opening..." : "View PDF"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}

        {!loading && !error && notes.length === 0 && (
          <p className="muted">
            No lecture notes available yet.
          </p>
        )}
      </div>
    </section>
  );
}
