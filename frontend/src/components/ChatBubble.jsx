export default function ChatBubble({ role, content, sources, timestamp }) {
  return (
    <div className={`chat-bubble ${role === "user" ? "user" : "assistant"}`}>
      <div className="bubble-meta">
        <b>{role === "user" ? "You" : "AI Tutor"}</b>
        {timestamp && <span>{new Date(timestamp).toLocaleTimeString()}</span>}
      </div>
      <div>{content}</div>
      {sources?.length > 0 && (
        <details>
          <summary>Sources</summary>
          <ul>
            {sources.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
