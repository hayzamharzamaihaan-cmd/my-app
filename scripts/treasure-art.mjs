import { GoogleGenAI } from '@google/genai';
import { writeFile } from 'node:fs/promises';

const gateway = new GoogleGenAI({ apiKey: process.env.NETLIFY_AI_GATEWAY_KEY, httpOptions: { baseUrl: process.env.NETLIFY_AI_GATEWAY_URL?.replace(/\/$/, '') } });
const result = await gateway.models.generateContent({
  model: 'gemini-3.1-flash-image',
  contents: 'Game key art for a premium golden collectible treasure game web dashboard, no text or typography whatsoever. Extremely wide 3:1 cinematic banner. The hero subject on the RIGHT half only: a large open beautifully designed dark chestnut wood and ornate polished gold treasure chest, glowing amber from within, surrounded by neatly stacked gold coins, a few suspended coins, tiny golden sparks, far underground vault ambiance. Hero chest three-quarter view slightly from below, chunky finely sculpted stylized videogame prop, beautifully polished 3D render, saturated brilliant honey gold light, deep warm near-black chiaroscuro, uncluttered. The entire LEFT 46% of the image must be empty very dark brown-black with a very subtle amber atmospheric gradient, no objects there, for white text overlay. No characters, no animals, no letters, no numbers, no logos, no frame. Museum-quality cinematic luxury game dashboard illustration.' ,
  config: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '21:9' } },
});
const image = result.candidates?.[0]?.content?.parts?.find(part => part.inlineData)?.inlineData;
if (!image) throw new Error('Image generation did not return an asset.');
await writeFile(`public/img/treasure.${image.mimeType === 'image/jpeg' ? 'jpg' : 'png'}`, Buffer.from(image.data, 'base64'));
