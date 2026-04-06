
import { GoogleGenAI, GenerateContentResponse, Type, Modality } from "@google/genai";

export interface TranslationResult {
  translatedText: string;
  isHandwritten: boolean;
}

export class GeminiTranslator {
  private ai: GoogleGenAI;

  constructor() {
    // Always use process.env.API_KEY directly in the named parameter.
    this.ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  }

  /**
   * Helper to execute API calls with exponential backoff for retriable errors.
   */
  private async callWithRetry<T>(
    operation: () => Promise<T>,
    maxRetries: number = 5,
    initialDelay: number = 5000
  ): Promise<T> {
    let lastError: any;
    for (let i = 0; i <= maxRetries; i++) {
      try {
        return await operation();
      } catch (error: any) {
        lastError = error;
        
        // Attempt to extract status code from error object or message
        let status = error?.status;
        const errorMessage = error?.message || "";
        const errorString = JSON.stringify(error).toLowerCase();
        
        if (!status) {
          if (errorMessage.includes('429') || 
              errorMessage.includes('RESOURCE_EXHAUSTED') || 
              errorString.includes('429') || 
              errorString.includes('resource_exhausted')) {
            status = 429;
          } else if (errorMessage.includes('500') || errorString.includes('500')) {
            status = 500;
          }
        }
        
        // If it's a 429 (Rate Limit) or 5xx (Server Error), we retry.
        if (i < maxRetries && (status === 429 || (status >= 500 && status < 600))) {
          const baseDelay = status === 429 ? 12000 : initialDelay;
          const delay = baseDelay * Math.pow(2, i);
          console.warn(`API error (${status}). Retrying in ${delay}ms... (Attempt ${i + 1}/${maxRetries})`);
          await new Promise(resolve => setTimeout(resolve, delay));
          continue;
        }
        throw error;
      }
    }
    throw lastError;
  }

  async translate(
    text: string, 
    targetLanguage: string, 
    fileData?: { data: string; mimeType: string }
  ): Promise<TranslationResult> {
    return this.callWithRetry(async () => {
      const modelName = 'gemini-3-flash-preview';
      
      const prompt = `You are a world-class professional translator and multimodal OCR expert. 
      Your task is to translate the provided content (Text, Document, or Image) into ${targetLanguage}. 
      
      CORE CAPABILITIES:
      1. IMAGES/PHOTOS: Perform high-accuracy OCR. Read handwritten notes, printed text on signage, or photos of books.
      2. PDF/DOCX: Extract all text from complex layouts, including headers, footers, and columns.
      3. TEXT FILES: Translate plain text faithfully.
      
      STRICT INSTRUCTIONS:
      - Maintain the original tone, technical terminology, and nuances. 
      - Detect if the source material is primarily HANDWRITTEN.
      - Return ONLY a JSON object matching the provided schema.
      - Do not add any conversational filler or descriptions of the input file.`;

      const parts: any[] = [{ text: prompt }];

      if (fileData) {
        const base64Data = fileData.data.includes(',') ? fileData.data.split(',')[1] : fileData.data;
        parts.push({
          inlineData: {
            data: base64Data,
            mimeType: fileData.mimeType
          }
        });
      }

      if (text.trim()) {
        parts.push({ text: `Source text to translate: ${text}` });
      }

      const aiInstance = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const response: GenerateContentResponse = await aiInstance.models.generateContent({
        model: modelName,
        contents: { parts },
        config: {
          temperature: 0.1,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              translatedText: {
                type: Type.STRING,
                description: "The complete translated content."
              },
              isHandwritten: {
                type: Type.BOOLEAN,
                description: "Set to true if the input contains handwritten text."
              }
            },
            required: ["translatedText", "isHandwritten"]
          }
        }
      });

      const result = JSON.parse(response.text || "{}");
      return {
        translatedText: result.translatedText || "Translation failed to return text.",
        isHandwritten: !!result.isHandwritten
      };
    });
  }

  async convertScript(text: string, targetScript: string): Promise<string> {
    return this.callWithRetry(async () => {
      // Use Pro model for complex linguistic script conversion tasks
      const aiInstance = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const response = await aiInstance.models.generateContent({
        model: 'gemini-3-pro-preview',
        contents: `You are a linguistic expert specializing in historical and regional scripts.
        Transliterate the following text exactly into the ${targetScript} script (also known as Mithilakshar). 
        
        CRITICAL: 
        1. Use the correct Unicode range for Tirhuta (U+11480–U+114DF). 
        2. DO NOT return Devanagari (Hindi characters) or Latin (English characters).
        3. Maintain punctuation and formatting.
        4. Return ONLY the transliterated text result.
        
        Text: ${text}`,
        config: {
          temperature: 0,
        }
      });
      return response.text?.trim() || text;
    });
  }

  async synthesizeSpeech(text: string): Promise<string> {
    return this.callWithRetry(async () => {
      const aiInstance = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const response = await aiInstance.models.generateContent({
        model: "gemini-2.5-flash-preview-tts",
        contents: [{ parts: [{ text: `Say clearly: ${text}` }] }],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) throw new Error("Failed to generate audio.");
      return base64Audio;
    });
  }
}
