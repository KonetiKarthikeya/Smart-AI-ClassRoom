export default function ChatHistorySidebar({
  sessions,
  activeSessionId,
  onSelect,
  onNewChat,
}) {
  return (
    <aside className="chat-history">
      <div className="row-between">
        <b>Chat history</b>
        <button className="btn tiny" onClick={onNewChat}>
          + New
        </button>
      </div>
      {sessions.map((s) => (
        <button
          key={s.id}
          className={`history-item ${activeSessionId === s.id ? "selected" : ""}`}
          onClick={() => onSelect(s.id)}
        >
          <b>{s.title}</b>
          <small>{s.message_count} messages</small>
        </button>
      ))}
      {!sessions.length && <span className="muted">No chats yet.</span>}
    </aside>
  );
}
