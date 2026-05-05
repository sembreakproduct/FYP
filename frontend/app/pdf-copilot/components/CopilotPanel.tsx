"use client";

import { FormEvent, useEffect, useState } from "react";
import { chatWithCopilot, getCopilotProvider } from "@/app/lib/api";
import type {
  PdfCopilotChatMessage,
  PdfCopilotProviderInfo,
} from "@/app/lib/types";

type Props = {
  formId: string;
  onApplySuggestions?: (s: { field: string; value: unknown }[]) => void;
};

export default function CopilotPanel({ formId, onApplySuggestions }: Props) {
  const [messages, setMessages] = useState<PdfCopilotChatMessage[]>([
    {
      role: "assistant",
      content:
        "Hi! I'm your copilot. Try: \"autofill from my profile\", \"what required fields are missing?\", or just click 💡 next to any field.",
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [provider, setProvider] = useState<PdfCopilotProviderInfo | null>(null);

  useEffect(() => {
    getCopilotProvider()
      .then(setProvider)
      .catch(() => setProvider({ name: "mock" }));
  }, []);

  async function send(e: FormEvent) {
    e.preventDefault();
    if (!input.trim() || loading) return;
    const userMsg: PdfCopilotChatMessage = { role: "user", content: input };
    const newMsgs = [...messages, userMsg];
    setMessages(newMsgs);
    setInput("");
    setLoading(true);
    try {
      const r = await chatWithCopilot(formId, newMsgs);
      setMessages([...newMsgs, { role: "assistant", content: r.reply }]);
      if (r.suggestions?.length && onApplySuggestions) {
        onApplySuggestions(
          r.suggestions.map((s) => ({ field: s.field, value: s.value })),
        );
      }
    } catch (err) {
      setMessages([
        ...newMsgs,
        {
          role: "assistant",
          content: `⚠️ ${err instanceof Error ? err.message : "Something went wrong"}`,
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="h-full flex flex-col">
      <div className="h-12 px-4 flex items-center border-b border-[#d9e2ec] bg-white">
        <span className="font-medium flex items-center gap-2 text-[#102a43]">
          <span>🤖</span> Copilot
        </span>
        {provider && (
          <span
            className={`ml-2 text-[10px] uppercase px-1.5 py-0.5 rounded ${
              provider.name === "deepseek"
                ? "text-emerald-700 bg-emerald-50 border border-emerald-200"
                : "text-amber-600 bg-amber-50 border border-amber-200"
            }`}
            title={provider.model || provider.name}
          >
            {provider.name === "deepseek"
              ? `deepseek · ${provider.model}`
              : provider.name}
          </span>
        )}
      </div>

      <div className="flex-1 overflow-auto p-3 space-y-3 bg-[#f0f4f8]">
        {messages.map((m, i) => (
          <div
            key={i}
            className={`text-sm rounded-lg p-2.5 max-w-[90%] whitespace-pre-wrap ${
              m.role === "user"
                ? "ml-auto bg-[#1f6f78] text-white"
                : "bg-white border border-[#d9e2ec] text-[#334e68]"
            }`}
          >
            {m.content}
          </div>
        ))}
        {loading && (
          <div className="text-xs text-[#829ab1]">Copilot is thinking…</div>
        )}
      </div>

      <form
        onSubmit={send}
        className="p-3 border-t border-[#d9e2ec] bg-white flex gap-2"
      >
        <input
          className="flex-1 rounded-lg border border-[#bcccdc] px-3 py-2 text-sm outline-none ring-[#1f6f78] focus:ring"
          placeholder="Ask the copilot…"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={loading}
        />
        <button
          className="rounded-lg bg-[#1f6f78] px-4 py-2 text-sm font-medium text-white hover:bg-[#15535a] disabled:opacity-60"
          disabled={loading || !input.trim()}
        >
          Send
        </button>
      </form>
    </div>
  );
}
