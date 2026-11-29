import { sortFollowups, type Followup } from "./dailyAssistant";

export function homeFollowups(tasks: readonly Followup[], today: string) {
  const pending = tasks.filter((task) => task.status === "pending");
  return {
    upcoming: sortFollowups(pending).slice(0, 3),
    today: sortFollowups(pending.filter((task) => task.date === today)),
    completed: sortFollowups(
      tasks.filter((task) => task.date === today && task.status === "done"),
    ),
  };
}
