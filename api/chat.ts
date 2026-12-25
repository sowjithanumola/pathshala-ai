type ChatMessage = { role: 'user' | 'assistant'; content: string };
type ChatAttachment = { name: string; mimeType: string; data: string };
type GeminiPart = { text: string } | { inline_data: { mime_type: string; data: string } };

const MAX_MESSAGES = 20;
const MAX_MESSAGE_LENGTH = 8000;
const ALLOWED_FILE_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/markdown',
  'text/csv',
];

type ApiRequest = { method?: string; body?: unknown };
type ApiResponse = {
  setHeader(name: string, value: string): void;
  status(code: number): ApiResponse;
  json(body: Record<string, unknown>): ApiResponse;
};

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      error: 'The AI tutor is not configured yet. Add GEMINI_API_KEY to your Vercel environment variables.',
    });
  }

  const body: unknown = typeof req.body === 'string' ? safeJson(req.body) : req.body;
  if (!isRecord(body)) {
    return res.status(400).json({ error: 'Invalid request body.' });
  }

  const incoming = Array.isArray(body.messages) ? body.messages : null;
  if (!incoming || incoming.length === 0 || incoming.length > MAX_MESSAGES) {
    return res.status(400).json({ error: 'Send between 1 and 20 chat messages.' });
  }

  const messages: ChatMessage[] = [];
  for (const item of incoming) {
    if (!isRecord(item) || (item.role !== 'user' && item.role !== 'assistant') || typeof item.content !== 'string') {
      return res.status(400).json({ error: 'Invalid chat message.' });
    }
    const content = item.content.trim();
    if (!content || content.length > MAX_MESSAGE_LENGTH) {
      return res.status(400).json({ error: 'Each message must contain 1–8,000 characters.' });
    }
    messages.push({ role: item.role, content });
  }

  if (messages[messages.length - 1].role !== 'user') {
    return res.status(400).json({ error: 'The latest message must be from the learner.' });
  }

  const attachmentsInput = Array.isArray(body.attachments) ? body.attachments : [];
  if (attachmentsInput.length > 4) {
    return res.status(400).json({ error: 'Attach up to four files per message.' });
  }

  const attachments: ChatAttachment[] = [];
  for (const item of attachmentsInput) {
    if (
      !isRecord(item) ||
      typeof item.name !== 'string' ||
      typeof item.mimeType !== 'string' ||
      typeof item.data !== 'string'
    ) {
      return res.status(400).json({ error: 'Invalid attachment.' });
    }
    if (!ALLOWED_FILE_TYPES.includes(item.mimeType)) {
      return res.status(400).json({ error: 'This file type is not supported.' });
    }
    // Keep requests below typical serverless request-body limits.
    if (item.data.length > 3_500_000) {
      return res.status(413).json({ error: 'Each file must be smaller than 2.5 MB.' });
    }
    attachments.push({
      name: item.name.slice(0, 160),
      mimeType: item.mimeType,
      data: item.data,
    });
  }

  const model = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
  const language = typeof body.language === 'string'
    ? body.language.slice(0, 40)
    : 'the learner’s preferred language';
  const thinkMode = body.thinkMode === true;

  const lastMessage = messages[messages.length - 1];
  const contents = messages.map((message, index) => {
    const parts: GeminiPart[] = [{ text: message.content }];

    if (index === messages.length - 1 && message.role === 'user') {
      for (const file of attachments) {
        if (file.mimeType.startsWith('text/')) {
          try {
            parts.push({ text: `\n\nAttached file: ${file.name}\n${decodeBase64Utf8(file.data)}` });
          } catch {
            parts.push({ text: `Could not read text attachment: ${file.name}` });
          }
        } else {
          parts.push({
            inline_data: {
              mime_type: file.mimeType,
              data: file.data,
            },
          });
        }
      }
    }

    return {
      role: message.role === 'assistant' ? 'model' : 'user',
      parts,
    };
  });

  // Keep the variable referenced to make the final-user-message condition explicit.
  void lastMessage;

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          system_instruction: {
            parts: [{
              text: `You are Pathshala AI Tutor, a patient, encouraging educational assistant for school students. Reply in ${language}. Explain concepts clearly at the learner’s level, use short steps and examples, and help them understand rather than simply giving unexplained answers. Be accurate; if unsure, say so. Keep content age-appropriate and safe. Do not ask for personal or sensitive information. Format answers with clear Markdown headings, bold text, lists, and equations when useful. ${thinkMode ? 'Use a careful step-by-step teaching approach, checking the reasoning before presenting a clear explanation.' : 'Keep explanations concise and easy to follow.'} When files are attached, inspect their content and answer questions about them.`,
            }],
          },
          contents,
          generationConfig: {
            temperature: 0.6,
            maxOutputTokens: 1200,
          },
        }),
      },
    );

    const data: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const providerMessage =
        isRecord(data) && isRecord(data.error) && typeof data.error.message === 'string'
          ? data.error.message
          : 'Unknown provider error';
      console.error('Gemini API request failed:', response.status, providerMessage);
      return res.status(response.status === 429 ? 429 : 502).json({
        error: response.status === 429
          ? 'The AI tutor is busy right now. Please wait a moment and try again.'
          : 'Gemini could not answer right now. Check the API key and model settings in Vercel.',
      });
    }

    const answer = isRecord(data) && Array.isArray(data.candidates)
      ? (() => {
          const first = data.candidates[0];
          if (!isRecord(first) || !isRecord(first.content) || !Array.isArray(first.content.parts)) return '';
          return first.content.parts
            .map((part: unknown) => isRecord(part) && typeof part.text === 'string' ? part.text : '')
            .join('')
            .trim();
        })()
      : '';

    if (!answer) {
      return res.status(502).json({
        error: 'Gemini returned an empty answer. Please try asking in a different way.',
      });
    }
    return res.status(200).json({ answer });
  } catch (error) {
    console.error('Gemini API connection failed:', error);
    return res.status(502).json({
      error: 'Could not connect to the AI tutor. Please check your connection and try again.',
    });
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function safeJson(value: string): unknown {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}

function decodeBase64Utf8(value: string): string {
  const binary = atob(value);
  const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}
