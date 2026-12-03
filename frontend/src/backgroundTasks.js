let tasks = [];
const listeners = new Set();

function publish() {
  for (const listener of listeners) listener(tasks);
}

export function getBackgroundTasks() {
  return tasks;
}

export function subscribeToBackgroundTasks(listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function startBackgroundTask(kind, message) {
  const id = `${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  tasks = [...tasks, { id, kind, message, status: "running" }];
  publish();
  return id;
}

export function finishBackgroundTask(id, details) {
  tasks = tasks.map((task) =>
    task.id === id ? { ...task, ...details, status: "complete" } : task,
  );
  publish();
}

export function failBackgroundTask(id, message) {
  tasks = tasks.map((task) =>
    task.id === id ? { ...task, message, status: "error" } : task,
  );
  publish();
}

export function dismissBackgroundTask(id) {
  tasks = tasks.filter((task) => task.id !== id);
  publish();
}
