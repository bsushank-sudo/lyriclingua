import { getZAI } from "@/lib/zai";

export type ChatMessage = { role: "user" | "assistant"; content: string };

/**
 * Plain-text completion. The SDK convention (per its docs) is to pass the
 * system prompt as the first `assistant` message.
 */
export async function chatText(systemPrompt: string, messages: ChatMessage[]): Promise<string> {
  const zai = await getZAI();
  const completion = await zai.chat.completions.create({
    messages: [
      { role: "assistant", content: systemPrompt },
      ...messages.map((m) => ({ role: m.role, content: m.content })),
    ],
    thinking: { type: "disabled" },
  });
  const content = completion.choices[0]?.message?.content;
  if (!content || !content.trim()) throw new Error("The AI returned an empty response");
  return content.trim();
}

function stripFences(text: string): string {
  return text
    .replace(/^\s*```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .trim();
}

/**
 * JSON completion with schema validation and one corrective retry.
 */
export async function chatJson<T>(
  systemPrompt: string,
  userPrompt: string,
  parse: (data: unknown) => T,
  retries = 1,
): Promise<T> {
  const zai = await getZAI();
  const convo: ChatMessage[] = [{ role: "user", content: userPrompt }];

  for (let attempt = 0; attempt <= retries; attempt++) {
    const completion = await zai.chat.completions.create({
      messages: [{ role: "assistant", content: systemPrompt }, ...convo],
      thinking: { type: "disabled" },
    });
    const raw = stripFences(completion.choices[0]?.message?.content ?? "");
    try {
      const data: unknown = JSON.parse(raw);
      return parse(data);
    } catch {
      if (attempt === retries) {
        throw new Error("The AI response could not be parsed. Please try again.");
      }
      convo.push({ role: "assistant", content: raw.slice(0, 500) });
      convo.push({
        role: "user",
        content:
          "That reply was not valid JSON matching the required schema. Answer again with ONLY the corrected JSON object. No markdown fences, no commentary, no extra keys.",
      });
    }
  }
  throw new Error("unreachable");
}
