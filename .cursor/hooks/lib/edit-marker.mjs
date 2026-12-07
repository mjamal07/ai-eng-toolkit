import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Returns the path of the "this conversation edited code" marker file, or
 * undefined when the conversation id is empty once sanitised.
 */
export function markerPath(conversationId) {
  const id = String(conversationId ?? "").replace(/[^a-zA-Z0-9-]/g, "");
  if (!id) return undefined;
  return join(tmpdir(), "ai-eng-toolkit", `${id}.edited`);
}
