import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { API_BASE } from "../config";
import { authHeaders, jsonHeaders } from "../authHelpers";

const allowedImageTypes = ["image/png", "image/jpeg", "image/webp", "image/gif"];

export default function StudentDoubtChat() {
  const navigate = useNavigate();
  const [sessions, setSessions] = useState([]);
  const [active, setActive] = useState(null);
  const [messages, setMessages] = useState([]);
  const [query, setQuery] = useState("");
  const [attachments, setAttachments] = useState([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const fileRef = useRef(null);
  const endRef = useRef(null);

  const loadSessions = async () => {
    const response = await fetch(`${API_BASE}/api/doubt/chat/history`, {
      headers: authHeaders(),
    });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.error || "Could not load chat history.");
    setSessions(data.sessions || []);
  };

  useEffect(() => {
    loadSessions()
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  const startNewChat = () => {
    setActive(null);
    setMessages([]);
    setAttachments([]);
    setQuery("");
    setError("");
  };

  const chooseChat = async (id) => {
    setError("");
    try {
      const response = await fetch(`${API_BASE}/api/doubt/chat/${id}/messages`, {
        headers: authHeaders(),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "Could not open this chat.");
      setActive(id);
      setMessages(data.messages || []);
    } catch (err) {
      setError(err.message);
    }
  };

  const createChat = async () => {
    const response = await fetch(`${API_BASE}/api/doubt/chat/create`, {
      method: "POST",
      headers: jsonHeaders(),
      body: JSON.stringify({ all_sources: true }),
    });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.error || "Could not start a chat.");
    setActive(data.session_id);
    return data.session_id;
  };

  const send = async (event) => {
    event.preventDefault();
    const question = query.trim();
    if ((!question && !attachments.length) || sending) return;
    setError("");
    setQuery("");
    setSending(true);
    const displayText = attachments.length
      ? `${question || "Please explain these files."}\n[Attached: ${attachments.map((file) => file.name).join(", ")}]`
      : question;
    setMessages((items) => [...items, { role: "user", content: displayText }]);
    try {
      const sessionId = active || (await createChat());
      const form = new FormData();
      form.append("session_id", sessionId);
      form.append("query", question || "Please explain the attached file and answer using relevant class material.");
      attachments.forEach((file) => form.append("attachments", file));
      const response = await fetch(`${API_BASE}/api/doubt/chat/send`, {
        method: "POST",
        headers: authHeaders(),
        body: form,
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "The AI tutor could not answer.");
      setMessages((items) => [...items, { role: "assistant", content: data.answer, sources: data.sources || [] }]);
      setAttachments([]);
      if (fileRef.current) fileRef.current.value = "";
      await loadSessions();
    } catch (err) {
      setMessages((items) => items.slice(0, -1));
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  const selectAttachments = (fileList) => {
    const newFiles = Array.from(fileList || []);
    if (!newFiles.length) return;
    const merged = [...attachments, ...newFiles];
    if (merged.length > 10) {
      setError("Attach up to 10 files per message.");
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    const unsupported = newFiles.find((file) => {
      const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
      const isPptx = file.name.toLowerCase().endsWith(".pptx") || file.type === "application/vnd.openxmlformats-officedocument.presentationml.presentation";
      return !isPdf && !isPptx && !allowedImageTypes.includes(file.type);
    });
    if (unsupported) {
      setError("Choose PDFs, PPTX presentations, or PNG, JPG, WEBP, or GIF images.");
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    if (merged.reduce((total, file) => total + file.size, 0) > 20 * 1024 * 1024) {
      setError("Combined attachments must be 20 MB or smaller.");
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    setError("");
    setAttachments(merged);
    if (fileRef.current) fileRef.current.value = "";
  };

  const removeAttachment = (index) => {
    setAttachments((files) => files.filter((_, fileIndex) => fileIndex !== index));
  };

  return (
    <div className="doubt-page">
      <aside className="doubt-chat-sidebar">
        <button className="btn secondary doubt-back" onClick={() => navigate("/student/dashboard")}>
          ← Dashboard
        </button>
        <button className="btn primary doubt-new-chat" onClick={startNewChat}>＋ New chat</button>
        <div className="doubt-history-title">Recent chats</div>
        <div className="doubt-history-list">
          {sessions.map((session) => (
            <button
              key={session.id}
              className={`doubt-history-item ${active === session.id ? "selected" : ""}`}
              onClick={() => chooseChat(session.id)}
            >
              <span>{session.title || "Classroom chat"}</span>
              <small>{session.message_count} messages</small>
            </button>
          ))}
          {!loading && !sessions.length && <p className="muted">Your conversations will appear here.</p>}
        </div>
        <div className="doubt-sidebar-foot">Answers use relevant classroom notes and knowledge base files.</div>
      </aside>

      <main className="doubt-chat-main">
        <header className="doubt-chat-header">
          <div className="doubt-chat-mark">AI</div>
          <div><b>AI Doubt Solver</b><small>Ask about your class material</small></div>
        </header>
        {error && <div className="alert error doubt-chat-error">{error}</div>}

        <div className={`doubt-thread ${messages.length ? "has-messages" : "welcome-thread"}`}>
          {!messages.length ? (
            <div className="doubt-welcome">
              <div className="doubt-welcome-mark">✦</div>
              <h1>What would you like to understand?</h1>
              <p>Ask a question about your class. I’ll look through relevant lecture notes and knowledge base files.</p>
            </div>
          ) : messages.map((message, index) => (
            <article className={`doubt-message ${message.role}`} key={`${message._id || "message"}-${index}`}>
              <div className="doubt-message-avatar">{message.role === "user" ? "Y" : "AI"}</div>
              <div className="doubt-message-body">
                <b>{message.role === "user" ? "You" : "AI Tutor"}</b>
                <p>{message.content}</p>
                {message.sources?.length > 0 && (
                  <div className="doubt-sources">
                    <span>Sources</span>
                    {message.sources.map((source) => <span className="doubt-source-chip" key={source}>{source}</span>)}
                  </div>
                )}
              </div>
            </article>
          ))}
          {sending && <div className="doubt-thinking"><span className="background-task-spinner" /> Searching your material and preparing an answer…</div>}
          <div ref={endRef} />
        </div>

        <div className="doubt-composer-wrap">
          {attachments.length > 0 && (
            <div className="doubt-attachment-list">
              {attachments.map((file, index) => (
                <div className="doubt-attachment-chip" key={`${file.name}-${file.lastModified}-${index}`}>
                  <span aria-hidden="true">▧</span><span>{file.name}</span>
                  <button type="button" aria-label={`Remove ${file.name}`} onClick={() => removeAttachment(index)}>×</button>
                </div>
              ))}
            </div>
          )}
          <form className="doubt-composer" onSubmit={send}>
            <button
              type="button"
              className="doubt-attach-button"
              aria-label="Attach a PDF or image"
              title="Attach a PDF or image"
              onClick={() => fileRef.current?.click()}
              disabled={sending}
            >＋</button>
            <input
              ref={fileRef}
              className="doubt-file-input"
              type="file"
              multiple
              accept="application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation,image/png,image/jpeg,image/webp,image/gif,.pdf,.pptx"
              onChange={(event) => selectAttachments(event.target.files)}
            />
            <textarea
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); send(event); }
              }}
              placeholder="Message AI Doubt Solver"
              rows={1}
              aria-label="Ask a question"
              disabled={sending}
            />
            <button className="doubt-send-button" type="submit" disabled={sending || (!query.trim() && !attachments.length)} aria-label="Send message">
              {sending ? <span className="doubt-send-spinner" /> : <span aria-hidden="true">↑</span>}
            </button>
          </form>
          <small className="doubt-composer-hint">Attach up to 10 PDFs, PPTX files, or images (20 MB combined). Answers include the source names used.</small>
        </div>
      </main>
    </div>
  );
}
