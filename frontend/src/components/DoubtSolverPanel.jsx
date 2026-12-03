import { useEffect, useRef, useState } from "react";
import { API_BASE } from "../config";
import { authHeaders, jsonHeaders } from "../authHelpers";
import ChatBubble from "./ChatBubble";
import ChatHistorySidebar from "./ChatHistorySidebar";
export default function DoubtSolverPanel() {
  const [notes, setNotes] = useState([]),
    [documents, setDocuments] = useState([]),
    [selected, setSelected] = useState([]),
    [selectedDocs, setSelectedDocs] = useState([]),
    [sessions, setSessions] = useState([]),
    [active, setActive] = useState(null),
    [messages, setMessages] = useState([]),
    [query, setQuery] = useState(""),
    [sending, setSending] = useState(false),
    [uploading, setUploading] = useState(false),
    [error, setError] = useState("");
  const end = useRef();
  const load = async () => {
    const [n, d, s] = await Promise.all([
      fetch(`${API_BASE}/api/doubt/notes`, { headers: authHeaders() }),
      fetch(`${API_BASE}/api/doubt/documents`, { headers: authHeaders() }),
      fetch(`${API_BASE}/api/doubt/chat/history`, { headers: authHeaders() }),
    ]);
    const nd = await n.json(),
      dd = await d.json(),
      sd = await s.json();
    if (nd.success) setNotes(nd.notes || []);
    if (dd.success) setDocuments(dd.documents || []);
    if (sd.success) setSessions(sd.sessions || []);
  };
  useEffect(() => {
    load().catch(() => setError("Could not load Knowledge Base sources."));
  }, []);
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);
  const upload = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setUploading(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("pdf_file", f);
      const r = await fetch(`${API_BASE}/api/doubt/upload-pdf`, {
        method: "POST",
        headers: authHeaders(),
        body: fd,
      });
      const d = await r.json();
      if (!r.ok || !d.success) throw new Error(d.error);
      setSelectedDocs((p) => [...p, d.document_id]);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };
  const newChat = async () => {
    if (!selected.length && !selectedDocs.length)
      return setError("Select lecture notes or upload a PDF first.");
    const r = await fetch(`${API_BASE}/api/doubt/chat/create`, {
      method: "POST",
      headers: jsonHeaders(),
      body: JSON.stringify({ note_ids: selected, document_ids: selectedDocs }),
    });
    const d = await r.json();
    if (!r.ok || !d.success) return setError(d.error);
    setActive(d.session_id);
    setMessages([]);
    load();
  };
  const choose = async (id) => {
    const r = await fetch(`${API_BASE}/api/doubt/chat/${id}/messages`, {
      headers: authHeaders(),
    });
    const d = await r.json();
    if (d.success) {
      setActive(id);
      setMessages(d.messages || []);
    }
  };
  const send = async (e) => {
    e.preventDefault();
    if (!query.trim() || !active || sending) return;
    const q = query.trim();
    setQuery("");
    setMessages((m) => [...m, { role: "user", content: q }]);
    setSending(true);
    try {
      const r = await fetch(`${API_BASE}/api/doubt/chat/send`, {
        method: "POST",
        headers: jsonHeaders(),
        body: JSON.stringify({ session_id: active, query: q }),
      });
      const d = await r.json();
      if (!r.ok || !d.success) throw new Error(d.error);
      setMessages((m) => [
        ...m,
        { role: "assistant", content: d.answer, sources: d.sources || [] },
      ]);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };
  return (
    <section>
      <div className="section-head">
        <div>
          <h2>AI Doubt Solver</h2>
          <p>
            Existing Knowledge Base chunks are reused for every query—no
            repeated chunking or document embedding.
          </p>
        </div>
      </div>
      {error && <div className="alert error">{error}</div>}
      <div className="doubt-layout">
        <div className="card kb-panel">
          <h3>Knowledge sources</h3>
          <p className="muted">
            Select generated lecture notes and/or upload a student PDF.
          </p>
          <label className="btn secondary full upload-inline">
            {uploading ? "Processing…" : "Upload PDF to Knowledge Base"}
            <input
              hidden
              type="file"
              accept="application/pdf"
              onChange={upload}
            />
          </label>
          <h4>Faculty lecture notes</h4>
          {notes.map((n) => (
            <label className="check-row" key={n.id}>
              <input
                type="checkbox"
                checked={selected.includes(n.id)}
                onChange={() =>
                  setSelected((p) =>
                    p.includes(n.id)
                      ? p.filter((x) => x !== n.id)
                      : [...p, n.id],
                  )
                }
              />
              <span>
                <b>{n.title}</b>
                <small>
                  {n.faculty_name} · {n.chunk_count || 0} chunks
                </small>
              </span>
            </label>
          ))}
          {documents.length > 0 && (
            <>
              <h4>My uploaded PDFs</h4>
              {documents.map((d) => (
                <label className="check-row" key={d.id}>
                  <input
                    type="checkbox"
                    checked={selectedDocs.includes(d.id)}
                    onChange={() =>
                      setSelectedDocs((p) =>
                        p.includes(d.id)
                          ? p.filter((x) => x !== d.id)
                          : [...p, d.id],
                      )
                    }
                  />
                  <span>
                    <b>{d.original_filename}</b>
                    <small>Persistent Knowledge Base</small>
                  </span>
                </label>
              ))}
            </>
          )}
          <button className="btn primary full" onClick={newChat}>
            Start new chat
          </button>
          <ChatHistorySidebar
            sessions={sessions}
            activeSessionId={active}
            onSelect={choose}
            onNewChat={newChat}
          />
        </div>
        <div className="card chat-panel">
          {!active ? (
            <div className="empty">
              <div className="big-icon">AI</div>
              <h3>Select sources and start a chat</h3>
            </div>
          ) : (
            <>
              <div className="chat-messages">
                {messages.map((m, i) => (
                  <ChatBubble key={i} {...m} />
                ))}
                {sending && <div className="typing">AI is thinking…</div>}
                <div ref={end} />
              </div>
              <form className="chat-form" onSubmit={send}>
                <input
                  className="input"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Ask about your lecture notes…"
                />
                <button className="btn primary" disabled={sending}>
                  Send
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
