import { Buffer } from 'node:buffer';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { GoogleGenAI } from '@google/genai';

interface VercelRequestLike extends IncomingMessage {
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
}

interface VercelResponseLike extends ServerResponse {
  status?: (code: number) => VercelResponseLike;
  json?: (payload: unknown) => void;
}

const ttsCache = new Map<string, string>();
const MAX_CACHE_ENTRIES = 120;

function readEnvApiKey(): string | null {
  const candidates = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_GENERATIVE_AI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.VITE_GEMINI_API_KEY,
  ];
  for (const raw of candidates) {
    if (!raw) continue;
    const cleaned = raw.trim().replace(/^["']|["']$/g, '');
    if (cleaned && cleaned !== 'MY_GEMINI_API_KEY') {
      return cleaned;
    }
  }
  return null;
}

function getAiClient(): GoogleGenAI | null {
  const apiKey = readEnvApiKey();
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sendJson(res: VercelResponseLike, statusCode: number, payload: unknown): void {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (typeof res.status === 'function') {
    const chained = res.status(statusCode);
    if (typeof chained?.json === 'function') {
      chained.json(payload);
      return;
    }
  }
  res.statusCode = statusCode;
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: VercelRequestLike): Promise<Record<string, unknown>> {
  const existing = req.body;
  if (existing !== undefined && existing !== null) {
    if (Buffer.isBuffer(existing)) {
      const text = existing.toString('utf8').trim();
      return text ? (JSON.parse(text) as Record<string, unknown>) : {};
    }
    if (typeof existing === 'string') {
      const text = existing.trim();
      return text ? (JSON.parse(text) as Record<string, unknown>) : {};
    }
    if (typeof existing === 'object') {
      return existing as Record<string, unknown>;
    }
  }

  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

function ensureWavBase64(base64Audio: string): string {
  const buf = Buffer.from(base64Audio, 'base64');
  // Check for "RIFF" header
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46
  ) {
    return base64Audio;
  }

  // Wrap raw 24kHz mono 16-bit PCM into a valid 44-byte WAV header
  const header = Buffer.alloc(44);
  const sampleRate = 24000;
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = buf.length;

  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, buf]).toString('base64');
}

function buildAnnouncementText(names: string[]): string {
  const cleaned = names
    .map((n) => String(n || '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, 8);

  if (cleaned.length === 0) return '';
  if (cleaned.length === 1) {
    return `Chúc mừng bạn ${cleaned[0]}!`;
  }
  const extraCount = names.length - cleaned.length;
  if (extraCount > 0) {
    return `Chúc mừng các bạn: ${cleaned.join(', ')}, và ${extraCount} bạn khác!`;
  }
  return `Chúc mừng các bạn: ${cleaned.join(', ')}!`;
}

function buildVoiceStyle(region: string, gender: string): string {
  const genderDesc =
    gender === 'male' ? 'warm, friendly male teacher' : 'warm, cheerful female teacher';

  if (region === 'northern') {
    return (
      `Speak in Vietnamese with a clear, standard Northern Vietnamese (Hanoi) accent, ${genderDesc} tone. ` +
      'Pronounce every Vietnamese syllable and tone mark naturally, clearly, and enthusiastically for a classroom.'
    );
  }

  return (
    `Speak in authentic Southern Vietnamese (Saigon / Ho Chi Minh City dialect, giọng miền Nam), ${genderDesc} tone. ` +
    'Use natural Southern Vietnamese pronunciation, gentle southern intonation, and crisp Vietnamese tone marks suitable for announcing student names in a lively Vietnamese classroom.'
  );
}

function classifyGeminiError(err: unknown): { status: number; message: string; code: string } {
  const rawMessage = err instanceof Error ? err.message : String(err || '');
  const upper = rawMessage.toUpperCase();

  if (upper.includes('429') || upper.includes('RESOURCE_EXHAUSTED') || upper.includes('QUOTA')) {
    return {
      status: 429,
      code: 'QUOTA_EXCEEDED',
      message: 'API Gemini TTS tạm hết hạn mức (429). Vui lòng thử lại sau hoặc kiểm tra hạn mức API Key.',
    };
  }
  if (
    upper.includes('401') ||
    upper.includes('403') ||
    upper.includes('API_KEY_INVALID') ||
    upper.includes('PERMISSION_DENIED')
  ) {
    return {
      status: 403,
      code: 'INVALID_API_KEY',
      message: 'GEMINI_API_KEY trên máy chủ không hợp lệ hoặc chưa được cấp quyền.',
    };
  }
  return {
    status: 500,
    code: 'TTS_UPSTREAM_ERROR',
    message: rawMessage || 'Lỗi máy chủ khi tạo giọng đọc AI.',
  };
}

export default async function handler(req: VercelRequestLike, res: VercelResponseLike) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Allow', 'GET, POST, OPTIONS');
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method === 'GET') {
    sendJson(res, 200, {
      ok: true,
      configured: Boolean(readEnvApiKey()),
    });
    return;
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST, OPTIONS');
    sendJson(res, 405, { error: 'Method Not Allowed' });
    return;
  }

  try {
    const body = await readJsonBody(req);

    let spokenText = '';
    if (Array.isArray(body?.names) && body.names.length > 0) {
      spokenText = buildAnnouncementText(body.names.map(String));
    } else if (typeof body?.text === 'string' && body.text.trim().length > 0) {
      spokenText = body.text.replace(/\s+/g, ' ').trim().slice(0, 220);
    }

    if (!spokenText) {
      sendJson(res, 400, { error: 'Thiếu nội dung tên cần đọc.' });
      return;
    }

    const region = body?.region === 'northern' ? 'northern' : 'southern';
    const gender = body?.gender === 'male' ? 'male' : 'female';
    const cacheKey = `${region}|${gender}|${spokenText}`;

    const cachedAudio = ttsCache.get(cacheKey);
    if (cachedAudio) {
      ttsCache.delete(cacheKey);
      ttsCache.set(cacheKey, cachedAudio);
      sendJson(res, 200, {
        audioBase64: cachedAudio,
        mimeType: 'audio/wav',
        spokenText,
        cached: true,
      });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      sendJson(res, 503, {
        code: 'MISSING_API_KEY',
        error:
          'Chưa cấu hình GEMINI_API_KEY trong Environment Variables trên Vercel nên chưa thể tạo giọng đọc AI.',
        fallbackRecommended: true,
      });
      return;
    }

    const voiceName = gender === 'male' ? 'Puck' : 'Kore';
    const stylePrompt = buildVoiceStyle(region, gender);
    const modelsToTry = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'];
    let rawAudioBase64: string | undefined;
    let lastError: unknown = null;

    for (const modelName of modelsToTry) {
      try {
        const response = await ai.models.generateContent({
          model: modelName,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: spokenText,
                  speechMetadata: {
                    style: stylePrompt,
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName,
                },
              },
            },
          },
        });

        const parts = response.candidates?.[0]?.content?.parts || [];
        const audioPart = parts.find((p) => Boolean(p?.inlineData?.data));
        rawAudioBase64 = audioPart?.inlineData?.data;
        if (rawAudioBase64) break;
      } catch (err) {
        lastError = err;
      }
    }

    if (!rawAudioBase64 && lastError) {
      const classified = classifyGeminiError(lastError);
      sendJson(res, classified.status, {
        code: classified.code,
        error: classified.message,
        fallbackRecommended: true,
      });
      return;
    }

    if (!rawAudioBase64) {
      sendJson(res, 502, {
        code: 'EMPTY_AUDIO',
        error: 'Không nhận được dữ liệu âm thanh từ dịch vụ Gemini TTS.',
        fallbackRecommended: true,
      });
      return;
    }

    const wavBase64 = ensureWavBase64(rawAudioBase64);

    if (ttsCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = ttsCache.keys().next().value;
      if (oldestKey) ttsCache.delete(oldestKey);
    }
    ttsCache.set(cacheKey, wavBase64);

    sendJson(res, 200, {
      audioBase64: wavBase64,
      mimeType: 'audio/wav',
      spokenText,
      cached: false,
    });
  } catch (error) {
    const classified = classifyGeminiError(error);
    sendJson(res, classified.status, {
      code: classified.code,
      error: classified.message,
      fallbackRecommended: true,
    });
  }
}
