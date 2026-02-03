import { GoogleGenAI } from "@google/genai";

export const generateSong = async (topic: string): Promise<string> => {
  if (!process.env.API_KEY) {
    throw new Error("API Key not found");
  }

  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  
  const prompt = `Write a song formatted in strict ChordPro syntax about: "${topic}".
  
  Rules:
  1. Use {title: ...} and {artist: ...} directives.
  2. Use {c: ...} for comments like Verse, Chorus.
  3. Use [Chord] syntax inline with lyrics.
  4. Include a bridge if appropriate.
  5. Ensure standard chord progression logic.
  6. Return ONLY the raw ChordPro text. No markdown block markers.`;

  try {
    const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: prompt,
    });
    
    // Clean up if the model adds markdown
    let text = response.text || '';
    text = text.replace(/```chordpro/g, '').replace(/```/g, '').trim();
    
    return text;
  } catch (error) {
    console.error("Error generating song:", error);
    throw error;
  }
};
