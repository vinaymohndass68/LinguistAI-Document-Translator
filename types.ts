
export interface TranslationHistoryItem {
  id: string;
  timestamp: number;
  source: string;
  translated: string;
  sourceLang: string;
  targetLang: string;
  isHandwritten: boolean;
}

export interface TranslationState {
  sourceText: string;
  translatedText: string;
  isTranslating: boolean;
  error: string | null;
  targetLanguage: string;
  fileName: string | null;
  isHandwritten: boolean | null;
  isOnline: boolean;
  history: TranslationHistoryItem[];
}

export const SUPPORTED_LANGUAGES = [
  "Arabic",
  "Bengali",
  "Chinese (Simplified)",
  "Chinese (Traditional)",
  "Dutch",
  "English",
  "French",
  "German",
  "Greek",
  "Hebrew",
  "Hindi",
  "Italian",
  "Japanese",
  "Korean",
  "Maithili",
  "Polish",
  "Portuguese",
  "Russian",
  "Spanish",
  "Swedish",
  "Tamil",
  "Thai",
  "Turkish",
  "Vietnamese"
].sort();

// Basic Offline Dictionary for common phrases
export const OFFLINE_DICTIONARY: Record<string, Record<string, string>> = {
  "English": {
    "hello": "Hello",
    "how are you": "How are you?",
    "thank you": "Thank you",
    "where is": "Where is...?",
    "help": "Help",
    "goodbye": "Goodbye",
    "yes": "Yes",
    "no": "No"
  },
  "Spanish": {
    "hello": "Hola",
    "how are you": "¿Cómo estás?",
    "thank you": "Gracias",
    "where is": "¿Dónde está...?",
    "help": "Ayuda",
    "goodbye": "Adiós",
    "yes": "Sí",
    "no": "No"
  },
  "French": {
    "hello": "Bonjour",
    "how are you": "Comment allez-vous?",
    "thank you": "Merci",
    "where is": "Où est...?",
    "help": "Aide",
    "goodbye": "Au revoir",
    "yes": "Oui",
    "no": "Non"
  },
  "German": {
    "hello": "Hallo",
    "how are you": "Wie geht es dir?",
    "thank you": "Danke",
    "where is": "Wo ist...?",
    "help": "Hilfe",
    "goodbye": "Auf Wiedersehen",
    "yes": "Ja",
    "no": "Nein"
  },
  "Hindi": {
    "hello": "नमस्ते",
    "how are you": "आप कैसे हैं?",
    "thank you": "धन्यवाद",
    "where is": "कहाँ है...?",
    "help": "मदद",
    "goodbye": "अलविदा",
    "yes": "हाँ",
    "no": "नहीं"
  }
};
