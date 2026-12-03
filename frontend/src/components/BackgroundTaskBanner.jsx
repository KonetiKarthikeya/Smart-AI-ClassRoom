import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  dismissBackgroundTask,
  getBackgroundTasks,
  subscribeToBackgroundTasks,
} from "../backgroundTasks";

export default function BackgroundTaskBanner() {
  const [tasks, setTasks] = useState(getBackgroundTasks);

  useEffect(
    () => subscribeToBackgroundTasks(setTasks),
    [],
  );

  if (!tasks.length) return null;

  return (
    <aside className="background-task-stack" aria-live="polite">
      {tasks.map((task) => (
        <div
          className={`background-task ${task.status}`}
          key={task.id}
          role="status"
        >
          {task.status === "running" && (
            <span className="background-task-spinner" aria-hidden="true" />
          )}
          <span className="background-task-message">{task.message}</span>
          {task.href && task.status === "complete" && (
            <Link className="btn secondary tiny" to={task.href}>
              {task.linkLabel || "Open"}
            </Link>
          )}
          {task.status !== "running" && (
            <button
              className="background-task-dismiss"
              type="button"
              aria-label="Dismiss notification"
              onClick={() => dismissBackgroundTask(task.id)}
            >
              ×
            </button>
          )}
        </div>
      ))}
    </aside>
  );
}
