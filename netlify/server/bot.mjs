import Anthropic from '@anthropic-ai/sdk';
import { GoogleGenAI } from '@google/genai';
import { and, count, desc, eq, gte } from 'drizzle-orm';
import { messages, records } from '../../db/schema.ts';
import { guide, rarities } from '../../src/rules.js';
import { AppError, assert, byId, put, str, transaction } from './core.mjs';

const instruction = `You are Lootlet Bot, a friendly guide only for the Lootlet game. Be concise and honest. You cannot perform player or owner actions and cannot access accounts, listings, live balances, or private messages outside this conversation. Only suggest features described here. ${guide.map(row => row.join(': ')).join(' ')} Rarities: ${rarities.join(', ')}. Publishing never lists a pack. The owner separately approves submitted listings. Listings start empty. File uploads support PNG, JPG and WEBP up to 3 MB. The creator can buy their own published pack in Pack Hub without listing it. Bazaar only sells Blooks and trade needs both players to review and confirm. Clans can be open or approval-only and creation costs 10 gems. In Events, join live events and complete missions to claim rewards. Daily and hourly rewards reset on UTC boundaries. Island builders use coins for props and gems for upgrades. Island movement is WASD, camera drag, Space to jump and E to enter buildings. Multiplayer games include Quiz Rush, Collect Quest, Blook Battle and Coin Sprint; use a room code to join a private lobby. Settings include sound, music, island controls, falling coins, and privacy. Profile displays up to four equipped Blooks.`;

export async function botReply(user, body) {
  const prompt = str(body.text, 600);
  const room = `bot:${user.id}`;
  const { history, provider } = await transaction(async db => {
    const config = (await byId(db, 'config', 'platform'))?.data ?? {};
    assert(config.aiEnabled !== false, 'Lootlet Bot is currently disabled.', 503);
    const used = (await db.select({ value: count() }).from(records).where(and(eq(records.kind, 'ai-use'), eq(records.owner, user.id), gte(records.created, new Date(Date.now() - 86_400_000).toISOString()))))[0].value;
    assert(used < (config.aiLimit ?? 10), 'You reached your Lootlet Bot limit. Try again tomorrow.', 429);
    const history = await db.select().from(messages).where(eq(messages.room, room)).orderBy(desc(messages.id)).limit(12);
    await put(db, 'ai-use', user.id, { provider: config.aiProvider || 'Gemini' });
    return { history: history.reverse(), provider: config.aiProvider };
  });
  let answer;
  try {
    if (provider === 'Anthropic') {
      const api = new Anthropic({ timeout: 18_000, maxRetries: 0 });
      const result = await api.messages.create({ model: 'claude-haiku-4-5', max_tokens: 420, system: instruction,
        messages: [...history.map(row => ({ role: row.role === 'bot' ? 'assistant' : 'user', content: row.body })), { role: 'user', content: prompt }] });
      answer = result.content.filter(part => part.type === 'text').map(part => part.text).join('\n');
    } else {
      const api = new GoogleGenAI({ httpOptions: { timeout: 18_000 } });
      const result = await api.models.generateContent({ model: 'gemini-3-flash-preview', config: { systemInstruction: instruction, maxOutputTokens: 1100 },
        contents: [...history.map(row => ({ role: row.role === 'bot' ? 'model' : 'user', parts: [{ text: row.body }] })), { role: 'user', parts: [{ text: prompt }] }] });
      answer = result.text;
    }
  } catch { throw new AppError('Lootlet Bot is unavailable right now. Your message was not posted to chat.', 503); }
  assert(answer?.trim(), 'Lootlet Bot returned an empty response. Please try again.', 503);
  await transaction(db => db.insert(messages).values([{ room, owner: user.id, body: prompt }, { room, owner: user.id, body: answer.slice(0, 4000), role: 'bot' }]));
  return {};
}
