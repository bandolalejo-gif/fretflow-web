
import { GoogleGenAI, Type } from "@google/genai";
// Fixed: Changed non-existent IntervalPattern to GeometricPattern from types.ts
import { GeometricPattern } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

// Fixed: Using GeometricPattern instead of the non-existent IntervalPattern
export async function generateNewPattern(): Promise<Partial<GeometricPattern>> {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: "Generate a new guitar fretboard interval pattern for a 4-string bass/guitar. Focus on shapes between strings 1-4 within frets 0-12.",
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            tonic: { type: Type.STRING },
            description: { type: Type.STRING },
            notes: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  string: { type: Type.INTEGER, description: "1 to 4" },
                  fret: { type: Type.INTEGER, description: "0 to 12" }
                },
                required: ["string", "fret"]
              }
            }
          },
          required: ["name", "tonic", "description", "notes"]
        }
      }
    });

    // Fixed: response.text is a property, not a function
    const data = JSON.parse(response.text || '{}');
    // Fixed: Structured return to match GeometricPattern and removed invalid fields
    return {
      name: data.name,
      description: data.description,
      notes: data.notes,
      id: Math.random().toString(36).substr(2, 9),
      module: 'anchors'
    };
  } catch (error) {
    console.error("Gemini generation failed:", error);
    return {};
  }
}

export async function getMusicalInsight(score: number): Promise<string> {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `The user just finished a session with a score of ${score}/10. Provide a short, inspiring "Zen Insight" (max 30 words) about how visual geometry helps musical memory.`,
      config: {
        systemInstruction: "You are a wise music mentor specializing in visualization and neuroplasticity."
      }
    });
    // Fixed: response.text is accessed as a property
    return response.text || "La música es geometría que se siente. Sigue visualizando.";
  } catch (error) {
    return "Tu mente está mapeando el diapasón. La precisión llegará con la repetición.";
  }
}
