import type { ConversationRun } from "./local-conversation-store.js";

type ActivityTask = {
  id: string;
  canvasId: string;
  status: ConversationRun["status"] | null;
  updatedAt: number;
};

/** Companion has no chat Git baseline. Unknown line totals must stay unknown. */
export const canvasActivitySnapshot = (canvasIds: string[], tasks: ActivityTask[], now = Date.now()) => ({
  canvases: canvasIds.map((canvasId) => {
    const entries = tasks.filter((task) => task.canvasId === canvasId);
    const count = (status: ActivityTask["status"]) => entries.filter((task) => task.status === status).length;
    const priority = (task: ActivityTask) => task.status === "needs_input" ? 2 :
      task.status === "failed" || task.status === "interrupted" ? 1 : 0;
    const attention = entries.filter(priority).sort((a, b) => priority(b) - priority(a) || b.updatedAt - a.updatedAt)[0];
    return {
      canvasId,
      running: count("running"), needsInput: count("needs_input"), failed: count("failed"),
      interrupted: count("interrupted"), completed: count("completed"), queued: 0,
      changes: null,
      updatedAt: Math.max(0, ...entries.map((task) => task.updatedAt)),
      ...(attention ? { attention: { conversationId: attention.id } } : {})
    };
  }),
  updatedAt: now
});
