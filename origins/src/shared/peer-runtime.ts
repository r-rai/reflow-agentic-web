// Shared BYOK key storage and OpenAI-compatible chat/tool-call runtime for Reflow peer origins.

export interface PeerToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface PeerRuntimeConfig {
  keyStorage: string;
  agentName: string;
  systemPrompt: string;
  tools: PeerToolDefinition[];
  onNoKeyFallback: (prompt: string) => unknown | Promise<unknown>;
  executeTool: (args: Record<string, unknown>, toolName: string) => unknown | Promise<unknown>;
}

interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content?: string | null;
  tool_call_id?: string;
  tool_calls?: Array<{
    id: string;
    type?: string;
    function: {
      name: string;
      arguments?: string;
    };
  }>;
}

interface ChatCompletionResponse {
  choices?: Array<{
    message?: ChatMessage;
  }>;
}

function resolveProvider(key: string): { base: string; model: string } {
  const base = key.startsWith("sk-or-")
    ? "https://openrouter.ai/api/v1"
    : key.startsWith("sk-")
      ? "https://api.openai.com/v1"
      : "https://api.otari.ai/api/v1";
  const model = key.startsWith("sk-or-")
    ? "google/gemma-4-31b-it:free"
    : key.startsWith("sk-")
      ? "gpt-4.1-mini"
      : "alibaba/qwen3.8-flash";
  return { base, model };
}

function stripThink(s: unknown): string {
  return String(s || "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .trim();
}

export function initPeerPage(config: PeerRuntimeConfig): void {
  const keyInput = document.getElementById("api-key") as HTMLInputElement | null;
  const saveKeyBtn = document.getElementById("save-key") as HTMLButtonElement | null;
  const promptInput = document.getElementById("prompt") as HTMLTextAreaElement | null;
  const sendBtn = document.getElementById("send-btn") as HTMLButtonElement | null;
  const statusEl = document.getElementById("status");
  const outEl = document.getElementById("output");

  if (!keyInput || !saveKeyBtn || !promptInput || !sendBtn || !statusEl || !outEl) {
    return;
  }

  keyInput.value = localStorage.getItem(config.keyStorage) || "";

  saveKeyBtn.addEventListener("click", () => {
    localStorage.setItem(config.keyStorage, keyInput.value.trim());
    statusEl.textContent = "Key saved locally in this browser.";
  });

  async function runTurn(): Promise<void> {
    const msg = promptInput!.value.trim();
    if (!msg) return;

    const key = (keyInput!.value || localStorage.getItem(config.keyStorage) || "").trim();
    if (!key) {
      const result = await config.onNoKeyFallback(msg);
      outEl!.textContent = JSON.stringify({ fallbackUsed: true, result }, null, 2);
      statusEl!.textContent = "Recorded Run (no key supplied)";
      return;
    }

    statusEl!.textContent = `Running ${config.agentName}...`;
    const { base, model } = resolveProvider(key);

    try {
      const messages: ChatMessage[] = [
        { role: "system", content: config.systemPrompt },
        { role: "user", content: msg },
      ];

      const postChat = async (payload: Record<string, unknown>): Promise<ChatCompletionResponse> => {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 10000);
        try {
          const r = await fetch(base + "/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: "Bearer " + key,
            },
            body: JSON.stringify(payload),
            signal: ctrl.signal,
          });
          if (!r.ok) throw new Error("HTTP " + r.status);
          return (await r.json()) as ChatCompletionResponse;
        } finally {
          clearTimeout(timer);
        }
      };

      const data = await postChat({
        model,
        messages,
        tools: config.tools,
        tool_choice: "auto",
      });
      const m = data.choices?.[0]?.message;

      if (m?.tool_calls?.length) {
        const tc = m.tool_calls[0];
        const args = JSON.parse(tc.function.arguments || "{}") as Record<string, unknown>;
        const toolResult = await config.executeTool(args, tc.function.name);
        messages.push(m, {
          role: "tool",
          tool_call_id: tc.id,
          content: JSON.stringify({ status: "succeeded", result: toolResult }),
        });
        const data2 = await postChat({ model, messages });
        outEl!.textContent =
          stripThink(data2.choices?.[0]?.message?.content) || JSON.stringify(toolResult, null, 2);
      } else {
        outEl!.textContent = stripThink(m?.content) || JSON.stringify(data, null, 2);
      }
      statusEl!.textContent = "Live";
    } catch (err) {
      outEl!.textContent = "Error from tool: " + String(err);
      statusEl!.textContent = "Error";
    }
  }

  sendBtn.addEventListener("click", runTurn);
  promptInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void runTurn();
    }
  });
}
