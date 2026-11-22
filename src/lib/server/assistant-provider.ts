import type { AssistantChatRequest } from './assistant-types';

export function assistantProviderConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key.length > 10 && !/replace|placeholder/iu.test(key));
}

/** External generation handles general guidance only. No database context, staff
 * identity, ticket details or earlier report responses are sent to the provider. */
export async function generalAssistantReply(request: AssistantChatRequest): Promise<string | null> {
  if (!assistantProviderConfigured()) return null;
  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-flash-latest';
  if (!/^[a-z0-9][a-z0-9._-]{0,99}$/iu.test(model)) return null;
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10_000),
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY!.trim() },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: 'أنت مساعد إرشادات عامة لنظام نقاط البيع. أجب بالعربية. لا تملك وصولاً إلى قاعدة البيانات أو حسابات المستخدمين أو التذاكر. لا تدّع تنفيذ عمليات أو عرض تقارير حية. وجّه المستخدم إلى تسجيل الدخول والصفحات المصرح بها للبيانات الداخلية.' }] },
        contents: [{ role: 'user', parts: [{ text: request.message }] }],
        generationConfig: { maxOutputTokens: 1024 },
      }),
    });
    if (!response.ok) { await response.body?.cancel(); return null; }
    if (!response.body) return null;
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    try {
      while (true) {
        const item = await reader.read();
        if (item.done) break;
        bytes += item.value.byteLength;
        if (bytes > 64 * 1024) { await reader.cancel(); return null; }
        chunks.push(item.value);
      }
    } finally { reader.releaseLock(); }
    const json: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!json || typeof json !== 'object' || !('candidates' in json) || !Array.isArray(json.candidates)) return null;
    const candidate: unknown = json.candidates[0];
    if (!candidate || typeof candidate !== 'object' || !('content' in candidate)) return null;
    const content = candidate.content;
    if (!content || typeof content !== 'object' || !('parts' in content) || !Array.isArray(content.parts)) return null;
    const part: unknown = content.parts[0];
    if (!part || typeof part !== 'object' || !('text' in part) || typeof part.text !== 'string' || !part.text.trim() || part.text.length > 8000) return null;
    return part.text.trim();
  } catch { return null; }
}
