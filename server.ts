import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Simple in-memory LRU cache for repeated student announcements (max 120 entries)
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

function ensureWavBase64(base64Audio: string): string {
  const buf = Buffer.from(base64Audio, 'base64');
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46
  ) {
    return base64Audio;
  }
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/tts', (_req, res) => {
    res.json({ ok: true, configured: Boolean(readEnvApiKey()) });
  });

  app.post('/api/tts', async (req, res) => {
    try {
      const body = req.body as {
        names?: unknown;
        text?: unknown;
        region?: unknown;
        gender?: unknown;
      };

      let spokenText = '';
      if (Array.isArray(body?.names) && body.names.length > 0) {
        spokenText = buildAnnouncementText(body.names.map(String));
      } else if (typeof body?.text === 'string' && body.text.trim().length > 0) {
        spokenText = body.text.replace(/\s+/g, ' ').trim().slice(0, 220);
      }

      if (!spokenText) {
        res.status(400).json({ error: 'Thiếu nội dung tên cần đọc.' });
        return;
      }

      const region = body?.region === 'northern' ? 'northern' : 'southern';
      const gender = body?.gender === 'male' ? 'male' : 'female';
      const cacheKey = `${region}|${gender}|${spokenText}`;

      const cachedAudio = ttsCache.get(cacheKey);
      if (cachedAudio) {
        // Refresh LRU order
        ttsCache.delete(cacheKey);
        ttsCache.set(cacheKey, cachedAudio);
        res.json({
          audioBase64: cachedAudio,
          mimeType: 'audio/wav',
          spokenText,
          cached: true,
        });
        return;
      }

      const ai = getAiClient();
      if (!ai) {
        res.status(503).json({
          code: 'MISSING_API_KEY',
          error: 'GEMINI_API_KEY chưa được cấu hình trên máy chủ.',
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
        throw lastError;
      }

      if (!rawAudioBase64) {
        res.status(502).json({
          code: 'EMPTY_AUDIO',
          error: 'Không nhận được dữ liệu âm thanh từ dịch vụ TTS.',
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

      res.json({
        audioBase64: wavBase64,
        mimeType: 'audio/wav',
        spokenText,
        cached: false,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Lỗi máy chủ khi tạo giọng đọc.';
      res.status(500).json({
        code: 'TTS_UPSTREAM_ERROR',
        error: message,
        fallbackRecommended: true,
      });
    }
  });

  if (IS_PROD) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distPath, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Not found');
      }
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
