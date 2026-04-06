
import React, { useState, useCallback, useRef, useEffect } from 'react';
import { GeminiTranslator } from './services/geminiService';
import { TranslationState, SUPPORTED_LANGUAGES, OFFLINE_DICTIONARY, TranslationHistoryItem } from './types';
import { 
  Languages, 
  Upload, 
  FileText, 
  Download, 
  Eraser, 
  ArrowRight, 
  CheckCircle2, 
  AlertCircle,
  Loader2,
  Copy,
  Check,
  Camera,
  X,
  RefreshCw,
  Sparkles,
  Pencil,
  History,
  Wifi,
  WifiOff,
  Trash2,
  ChevronRight,
  Volume2,
  VolumeX,
  FileDigit,
  FileCode,
  Image as ImageIcon,
  FileDown
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';

// Audio decoding utilities
function decodeBase64(base64: string) {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

async function decodeAudioData(
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number,
  numChannels: number,
): Promise<AudioBuffer> {
  const dataInt16 = new Int16Array(data.buffer);
  const frameCount = dataInt16.length / numChannels;
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) {
      channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
    }
  }
  return buffer;
}

const App: React.FC = () => {
  const [state, setState] = useState<TranslationState>({
    sourceText: '',
    translatedText: '',
    isTranslating: false,
    error: null,
    targetLanguage: 'Spanish',
    fileName: null,
    isHandwritten: null,
    isOnline: navigator.onLine,
    history: []
  });

  const [fileBase64, setFileBase64] = useState<{ data: string; mimeType: string } | null>(null);
  const [originalTranslatedText, setOriginalTranslatedText] = useState<string>('');
  const [isCopied, setIsCopied] = useState(false);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const [isConvertingScript, setIsConvertingScript] = useState(false);
  const [currentScript, setCurrentScript] = useState<'Standard' | 'Tirhuta'>('Standard');
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const activeAudioSourceRef = useRef<AudioBufferSourceNode | null>(null);

  // Persistence: Load history on mount
  useEffect(() => {
    const savedHistory = localStorage.getItem('linguist_history');
    if (savedHistory) {
      try {
        setState(prev => ({ ...prev, history: JSON.parse(savedHistory) }));
      } catch (e) {
        console.error("Failed to parse history", e);
      }
    }

    const handleOnline = () => setState(prev => ({ ...prev, isOnline: true }));
    const handleOffline = () => setState(prev => ({ ...prev, isOnline: false }));

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (audioContextRef.current) {
        audioContextRef.current.close();
      }
    };
  }, []);

  const updateHistory = (item: TranslationHistoryItem) => {
    setState(prev => {
      const newHistory = [item, ...prev.history].slice(0, 50);
      localStorage.setItem('linguist_history', JSON.stringify(newHistory));
      return { ...prev, history: newHistory };
    });
  };

  const clearHistory = () => {
    localStorage.removeItem('linguist_history');
    setState(prev => ({ ...prev, history: [] }));
  };

  const stopSpeech = useCallback(() => {
    if (activeAudioSourceRef.current) {
      activeAudioSourceRef.current.stop();
      setIsSpeaking(false);
    }
  }, []);

  const resetAll = useCallback(() => {
    setState(prev => ({
      ...prev,
      sourceText: '',
      translatedText: '',
      error: null,
      fileName: null,
      isHandwritten: null,
    }));
    setFileBase64(null);
    setCapturedImage(null);
    setOriginalTranslatedText('');
    setCurrentScript('Standard');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    stopSpeech();
  }, [stopSpeech]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (!state.isOnline) {
        setState(prev => ({ ...prev, error: "Cloud processing requires internet for PDF, Doc, and Images." }));
        return;
      }
      if (file.size > 15 * 1024 * 1024) {
        setState(prev => ({ ...prev, error: "File too large. Please upload files under 15MB." }));
        return;
      }

      const reader = new FileReader();
      reader.onload = () => {
        setFileBase64({
          data: reader.result as string,
          mimeType: file.type || 'application/octet-stream'
        });
        setState(prev => ({ 
          ...prev, 
          fileName: file.name,
          error: null,
          isHandwritten: null
        }));
      };
      reader.readAsDataURL(file);
    }
  };

  const startCamera = async () => {
    if (!state.isOnline) {
      setState(prev => ({ ...prev, error: "AI Vision features require an internet connection." }));
      return;
    }
    setIsCameraOpen(true);
    setCapturedImage(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ 
        video: { facingMode: 'environment' } 
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch (err) {
      console.error("Camera access error:", err);
      setState(prev => ({ ...prev, error: "Unable to access camera. Please check permissions." }));
      setIsCameraOpen(false);
    }
  };

  const stopCamera = () => {
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach(track => track.stop());
    }
    setIsCameraOpen(false);
  };

  const takePhoto = () => {
    if (videoRef.current && canvasRef.current) {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        setCapturedImage(dataUrl);
      }
    }
  };

  const usePhoto = () => {
    if (capturedImage) {
      setFileBase64({
        data: capturedImage,
        mimeType: 'image/jpeg'
      });
      setState(prev => ({ 
        ...prev, 
        fileName: 'Captured Note.jpg',
        error: null,
        isHandwritten: null
      }));
      stopCamera();
    }
  };

  const formatErrorMessage = (err: any) => {
    let msg = '';
    if (typeof err === 'string') {
      msg = err;
    } else if (err?.message) {
      msg = err.message;
    } else {
      msg = JSON.stringify(err);
    }

    const lowerMsg = msg.toLowerCase();
    if (lowerMsg.includes('429') || lowerMsg.includes('quota') || lowerMsg.includes('resource_exhausted')) {
      return "Global quota reached. The Gemini Free Tier has strict usage limits. Please wait at least 60 seconds before trying again, or try using smaller text segments.";
    }
    return msg;
  };

  const handleSpeak = async () => {
    if (!state.translatedText || isSpeaking) return;
    if (!state.isOnline) {
      setState(prev => ({ ...prev, error: "AI Voice requires internet." }));
      return;
    }
    setIsSpeaking(true);
    try {
      const translator = new GeminiTranslator();
      const base64Audio = await translator.synthesizeSpeech(state.translatedText);
      if (!audioContextRef.current) {
        audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      }
      const audioBuffer = await decodeAudioData(decodeBase64(base64Audio), audioContextRef.current, 24000, 1);
      if (activeAudioSourceRef.current) activeAudioSourceRef.current.stop();
      const source = audioContextRef.current.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(audioContextRef.current.destination);
      source.onended = () => setIsSpeaking(false);
      source.start();
      activeAudioSourceRef.current = source;
    } catch (err) {
      console.error("Speech error", err);
      setState(prev => ({ ...prev, error: formatErrorMessage(err) }));
      setIsSpeaking(false);
    }
  };

  const handleTranslate = async () => {
    if (!state.sourceText.trim() && !fileBase64) {
      setState(prev => ({ ...prev, error: "Please enter text or upload a file (PDF, Image, Doc)." }));
      return;
    }

    if (!state.isOnline) {
      const cleanText = state.sourceText.toLowerCase().trim();
      const dictionary = OFFLINE_DICTIONARY[state.targetLanguage];
      const result = dictionary?.[cleanText] || (cleanText.startsWith('where is') && dictionary?.['where is'] ? dictionary['where is'].replace('...', cleanText.replace('where is', '').trim()) : null);
      
      if (result) {
        setState(prev => ({ ...prev, translatedText: result, isHandwritten: false, isTranslating: false }));
        setOriginalTranslatedText(result);
        return;
      } else {
        setState(prev => ({ ...prev, error: "Offline mode only supports common phrases. Vision/Docs require internet." }));
        return;
      }
    }

    setState(prev => ({ ...prev, isTranslating: true, error: null }));
    setCurrentScript('Standard');
    try {
      const translator = new GeminiTranslator();
      const result = await translator.translate(state.sourceText, state.targetLanguage, fileBase64 || undefined);
      
      const historyItem: TranslationHistoryItem = {
        id: Date.now().toString(),
        timestamp: Date.now(),
        source: state.sourceText || state.fileName || "File Content",
        translated: result.translatedText,
        sourceLang: "Auto",
        targetLang: state.targetLanguage,
        isHandwritten: result.isHandwritten
      };
      updateHistory(historyItem);
      setOriginalTranslatedText(result.translatedText);
      setState(prev => ({ ...prev, translatedText: result.translatedText, isHandwritten: result.isHandwritten, isTranslating: false }));
    } catch (err: any) {
      console.error("Translation error", err);
      setState(prev => ({ ...prev, error: formatErrorMessage(err), isTranslating: false }));
    }
  };

  const handleScriptToggle = async () => {
    if (!state.translatedText || state.isTranslating || isConvertingScript) return;
    
    if (currentScript === 'Tirhuta') {
      setState(prev => ({ ...prev, translatedText: originalTranslatedText }));
      setCurrentScript('Standard');
      return;
    }

    setIsConvertingScript(true);
    try {
      const translator = new GeminiTranslator();
      // Use the standard translated text as the source for transliteration
      const converted = await translator.convertScript(originalTranslatedText || state.translatedText, 'Tirhuta (Mithilakshar)');
      setState(prev => ({ ...prev, translatedText: converted }));
      setCurrentScript('Tirhuta');
    } catch (err: any) {
      setState(prev => ({ ...prev, error: formatErrorMessage(err) }));
    } finally {
      setIsConvertingScript(false);
    }
  };

  const handleDownloadTXT = (text: string, filename?: string) => {
    const BOM = "\uFEFF";
    const blob = new Blob([BOM + text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `translated_${filename || 'result'}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleDownloadPDF = async (text: string, lang: string, filename?: string) => {
    if (!text || isGeneratingPDF) return;
    setIsGeneratingPDF(true);
    
    try {
      const printContainer = document.createElement('div');
      printContainer.style.position = 'fixed';
      printContainer.style.top = '-10000px';
      printContainer.style.width = '210mm'; 
      printContainer.style.padding = '20mm';
      printContainer.style.backgroundColor = 'white';
      printContainer.style.fontFamily = currentScript === 'Tirhuta' ? "'Noto Sans Tirhuta', sans-serif" : "'Inter', sans-serif";
      printContainer.style.color = '#0f172a';
      
      printContainer.innerHTML = `
        <div style="border-bottom: 2px solid #3b82f6; padding-bottom: 10px; margin-bottom: 30px; display: flex; justify-content: space-between; align-items: flex-end;">
          <div>
            <h1 style="margin: 0; font-size: 24px; font-weight: 900; color: #1e293b; font-family: 'Inter', sans-serif;">LinguistAI</h1>
            <p style="margin: 0; font-size: 10px; font-weight: 700; color: #64748b; text-transform: uppercase; font-family: 'Inter', sans-serif;">Professional Document Translation</p>
          </div>
          <div style="text-align: right; font-family: 'Inter', sans-serif;">
            <p style="margin: 0; font-size: 10px; font-weight: 600; color: #94a3b8;">${new Date().toLocaleString()}</p>
            <p style="margin: 0; font-size: 12px; font-weight: 800; color: #3b82f6;">Target Language: ${lang} ${currentScript === 'Tirhuta' ? '(Tirhuta Script)' : ''}</p>
          </div>
        </div>
        <div style="font-size: 14px; line-height: 1.6; white-space: pre-wrap; word-break: break-word;">${text}</div>
        <div style="margin-top: 50px; padding-top: 10px; border-top: 1px solid #e2e8f0; font-size: 8px; color: #94a3b8; text-align: center; font-family: 'Inter', sans-serif;">
          Generated by LinguistAI - Professional Multimodal Translation Engine
        </div>
      `;
      
      document.body.appendChild(printContainer);
      
      const canvas = await html2canvas(printContainer, {
        scale: 2, 
        useCORS: true,
        logging: false,
        backgroundColor: '#ffffff'
      });
      
      const imgData = canvas.toDataURL('image/jpeg', 0.95);
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
      
      pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, pdfHeight);
      pdf.save(`translated_${filename || 'result'}.pdf`);
      
      document.body.removeChild(printContainer);
    } catch (err) {
      console.error("PDF generation failed", err);
      setState(prev => ({ ...prev, error: "Failed to generate PDF. Please try Text download." }));
    } finally {
      setIsGeneratingPDF(false);
    }
  };

  const getFileIcon = () => {
    if (!fileBase64) return <FileText className="w-6 h-6" />;
    if (fileBase64.mimeType.includes('image')) return <ImageIcon className="w-6 h-6" />;
    if (fileBase64.mimeType.includes('pdf')) return <FileDigit className="w-6 h-6 text-red-500" />;
    return <FileCode className="w-6 h-6 text-blue-500" />;
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20 transition-all">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="bg-blue-600 p-2 rounded-xl shadow-lg shadow-blue-200">
              <Languages className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-black text-slate-900 tracking-tight leading-none">LinguistAI</h1>
              <div className="flex items-center gap-1.5 mt-0.5">
                <div className={`w-1.5 h-1.5 rounded-full ${state.isOnline ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`}></div>
                <span className={`text-[10px] font-bold uppercase tracking-widest ${state.isOnline ? 'text-emerald-600' : 'text-amber-600'}`}>
                  {state.isOnline ? 'Live AI Engine' : 'Offline Mode'}
                </span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <button onClick={() => setIsHistoryOpen(true)} className="p-2 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-all">
              <History className="w-5 h-5" />
            </button>
            <button onClick={resetAll} className="hidden sm:flex items-center gap-2 text-sm font-bold text-slate-500 hover:text-slate-800 px-3 py-1.5">
              <Eraser className="w-4 h-4" />
              Reset
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl mx-auto w-full p-4 lg:p-8 space-y-6">
        <div className="bg-white rounded-3xl shadow-sm border border-slate-200 p-5 lg:p-6 flex flex-col xl:flex-row gap-6 items-center justify-between">
          <div className="flex flex-col gap-2 w-full xl:w-auto">
            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Translation Language</label>
            <select 
              value={state.targetLanguage}
              onChange={(e) => setState(prev => ({ ...prev, targetLanguage: e.target.value }))}
              className="bg-slate-50 border border-slate-200 rounded-2xl px-5 py-3 text-slate-800 font-bold focus:ring-2 focus:ring-blue-500 transition-all outline-none min-w-[240px] cursor-pointer shadow-sm"
            >
              {SUPPORTED_LANGUAGES.map(lang => (
                <option key={lang} value={lang}>{lang}</option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap gap-3 w-full xl:w-auto">
            <button onClick={startCamera} disabled={!state.isOnline} className="flex-1 flex items-center justify-center gap-2 px-5 py-3 rounded-2xl font-bold bg-white border border-slate-200 hover:border-blue-300 hover:bg-blue-50/50 text-slate-700 shadow-sm disabled:opacity-50">
              <Camera className="w-4 h-4 text-blue-600" />
              Scan Photo
            </button>
            <button onClick={() => fileInputRef.current?.click()} disabled={!state.isOnline} className="flex-1 flex items-center justify-center gap-2 px-5 py-3 rounded-2xl font-bold bg-white border border-slate-200 hover:border-blue-300 hover:bg-blue-50/50 text-slate-700 shadow-sm disabled:opacity-50">
              <Upload className="w-4 h-4 text-blue-600" />
              Doc, PDF, Image
              <input type="file" ref={fileInputRef} className="hidden" accept=".pdf,.txt,.doc,.docx,image/*" onChange={handleFileChange} />
            </button>
            <button disabled={state.isTranslating} onClick={handleTranslate} className="w-full sm:w-auto flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 px-10 py-3 rounded-2xl font-black text-white shadow-xl shadow-blue-200 transition-all active:scale-95">
              {state.isTranslating ? <Loader2 className="w-5 h-5 animate-spin" /> : <><Sparkles className="w-4 h-4" /> Translate</>}
            </button>
          </div>
        </div>

        {state.error && (
          <div className="bg-red-50 border border-red-100 text-red-700 px-4 py-4 rounded-2xl flex items-center gap-3 animate-in slide-in-from-top-2 shadow-sm">
            <AlertCircle className="w-5 h-5 text-red-500" />
            <div className="flex-1">
              <p className="text-sm font-semibold">{state.error}</p>
            </div>
            <button onClick={() => setState(p => ({ ...p, error: null }))} className="ml-auto p-1 hover:bg-red-100 rounded-lg"><X className="w-4 h-4" /></button>
          </div>
        )}

        {state.fileName && !state.translatedText && (
          <div className="bg-blue-50 border border-blue-100 text-blue-700 px-4 py-3 rounded-2xl flex items-center justify-between animate-in fade-in shadow-sm">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-white border border-blue-200 flex items-center justify-center overflow-hidden shadow-inner">
                {fileBase64?.mimeType.startsWith('image/') ? (
                   <img src={fileBase64.data} alt="preview" className="w-full h-full object-cover" />
                ) : getFileIcon()}
              </div>
              <div>
                <p className="text-[10px] text-blue-500 font-black uppercase tracking-widest">Processing {fileBase64?.mimeType.split('/')[1].toUpperCase() || 'FILE'}</p>
                <p className="text-sm font-black underline decoration-blue-200 leading-tight">{state.fileName}</p>
              </div>
            </div>
            <button onClick={() => { setFileBase64(null); setState(p => ({ ...p, fileName: null })); }} className="text-xs font-black uppercase text-slate-400 hover:text-red-500 px-3 py-2 transition-colors">Cancel</button>
          </div>
        )}

        <div className="grid lg:grid-cols-2 gap-6 h-full min-h-[500px]">
          <div className="flex flex-col bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden group hover:border-blue-200 transition-all">
            <div className="px-6 py-4 border-b border-slate-100 flex justify-between items-center bg-slate-50/30">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Input Text or File Content</span>
              <span className="text-[9px] bg-white border border-slate-200 px-2.5 py-1 rounded-full text-slate-400 font-black uppercase tracking-widest">Multi-lingual Detection</span>
            </div>
            <textarea
              value={state.sourceText}
              onChange={(e) => setState(prev => ({ ...prev, sourceText: e.target.value }))}
              placeholder="Paste text, upload a PDF, or drop an image of notes..."
              className="flex-1 p-8 text-lg text-slate-700 placeholder:text-slate-300 resize-none outline-none leading-relaxed font-medium bg-transparent"
            />
          </div>

          <div className="flex flex-col bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden relative group hover:border-blue-200 transition-all">
            <div className="px-6 py-4 border-b border-slate-100 flex justify-between items-center bg-slate-50/30">
              <div className="flex items-center gap-3">
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{state.targetLanguage} Translation</span>
                {state.isHandwritten && (
                  <span className="flex items-center gap-1.5 px-3 py-1 bg-amber-50 text-amber-700 text-[9px] font-black rounded-full uppercase tracking-widest border border-amber-100 animate-in fade-in">
                    <Pencil className="w-3 h-3" /> Handwriting Detected
                  </span>
                )}
              </div>
              <div className="flex gap-2 items-center">
                {state.translatedText && state.targetLanguage === 'Maithili' && (
                  <button 
                    onClick={handleScriptToggle} 
                    disabled={isConvertingScript}
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${currentScript === 'Tirhuta' ? 'bg-amber-100 text-amber-700 border border-amber-200' : 'bg-slate-100 text-slate-600 hover:bg-blue-50 hover:text-blue-600'}`}
                  >
                    {isConvertingScript ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
                    {currentScript === 'Tirhuta' ? 'Script: Tirhuta' : 'Convert to Tirhuta'}
                  </button>
                )}
                {state.translatedText && (
                  <>
                    <button onClick={isSpeaking ? stopSpeech : handleSpeak} title="Voice" className={`p-2 rounded-xl transition-all ${isSpeaking ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-blue-600 hover:bg-blue-50'}`}>
                      {isSpeaking ? <VolumeX className="w-4 h-4 animate-pulse" /> : <Volume2 className="w-4 h-4" />}
                    </button>
                    <button onClick={() => { navigator.clipboard.writeText(state.translatedText); setIsCopied(true); setTimeout(() => setIsCopied(false), 2000); }} className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition-all">
                      {isCopied ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                    </button>
                    <button 
                      onClick={() => handleDownloadTXT(state.translatedText, state.fileName?.split('.')[0])} 
                      title="Download TXT"
                      className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition-all"
                    >
                      <FileDown className="w-4 h-4" />
                    </button>
                    <button 
                      onClick={() => handleDownloadPDF(state.translatedText, state.targetLanguage, state.fileName?.split('.')[0])} 
                      title="Download PDF"
                      disabled={isGeneratingPDF}
                      className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-all disabled:opacity-50"
                    >
                      {isGeneratingPDF ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDigit className="w-4 h-4" />}
                    </button>
                  </>
                )}
              </div>
            </div>
            <textarea 
              value={state.translatedText} 
              readOnly 
              placeholder="AI translation results..." 
              className={`flex-1 p-8 text-lg text-slate-800 placeholder:text-slate-300 resize-none outline-none leading-relaxed font-bold bg-transparent ${currentScript === 'Tirhuta' ? 'font-tirhuta' : ''}`} 
            />
            {state.isTranslating && (
              <div className="absolute inset-0 bg-white/90 backdrop-blur-lg flex flex-col items-center justify-center gap-4 z-10">
                <div className="p-8 bg-white rounded-3xl shadow-2xl border border-blue-50 animate-bounce">
                  <span className="text-4xl">✨</span>
                </div>
                <p className="text-slate-900 font-black text-2xl tracking-tight">AI Analyzing Layout</p>
                <p className="text-slate-500 text-sm font-medium">Processing documents and nuances...</p>
              </div>
            )}
          </div>
        </div>
      </main>

      {isCameraOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-4 backdrop-blur-xl animate-in fade-in">
          <div className="bg-slate-900 rounded-[2.5rem] overflow-hidden shadow-2xl w-full max-w-2xl border border-slate-800 flex flex-col">
            <div className="px-8 py-6 flex justify-between items-center border-b border-slate-800">
              <h3 className="text-white font-black text-xl flex items-center gap-3"><Camera className="w-6 h-6 text-blue-500" /> AI Document Scanner</h3>
              <button onClick={stopCamera} className="p-2.5 text-slate-500 hover:text-white"><X className="w-6 h-6" /></button>
            </div>
            <div className="relative aspect-[4/3] bg-black">
              {!capturedImage ? <video ref={videoRef} autoPlay playsInline className="w-full h-full object-cover" /> : <img src={capturedImage} alt="Captured" className="w-full h-full object-contain" />}
              {!capturedImage && <div className="absolute inset-0 pointer-events-none border-[32px] border-black/40"><div className="w-full h-1 bg-blue-500 shadow-[0_0_15px_rgba(59,130,246,0.8)] animate-[scan_2s_infinite]"></div></div>}
            </div>
            <div className="p-8 flex gap-4">
              {!capturedImage ? <button onClick={takePhoto} className="flex-1 bg-white hover:bg-slate-100 text-slate-900 py-4 rounded-2xl font-black flex items-center justify-center gap-3 active:scale-95 transition-all"><Camera className="w-5 h-5" /> Capture Page</button> : (
                <>
                  <button onClick={() => setCapturedImage(null)} className="flex-1 bg-slate-800 text-white py-4 rounded-2xl font-black transition-all">Retake</button>
                  <button onClick={usePhoto} className="flex-1 bg-blue-600 text-white py-4 rounded-2xl font-black shadow-xl transition-all active:scale-95">Use This Photo</button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {isHistoryOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-sm animate-in fade-in">
          <div className="fixed inset-0" onClick={() => setIsHistoryOpen(false)}></div>
          <div className="relative w-full max-w-md bg-white h-full shadow-2xl flex flex-col animate-in slide-in-from-right duration-500">
            <div className="px-6 py-6 border-b flex items-center justify-between">
              <h3 className="font-black text-xl tracking-tight text-slate-900 flex items-center gap-2"><History className="w-6 h-6 text-blue-600" /> History</h3>
              <button onClick={() => setIsHistoryOpen(false)} className="p-2 hover:bg-slate-50 rounded-lg"><X className="w-6 h-6 text-slate-400" /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {state.history.length === 0 ? <p className="text-center text-slate-400 mt-20 font-bold">No translations yet</p> : state.history.map((item) => (
                <div key={item.id} className="bg-slate-50 border border-slate-100 rounded-2xl p-4 group hover:bg-white transition-all shadow-sm">
                  <div className="flex justify-between items-center mb-1"><span className="text-[9px] font-black uppercase text-blue-600">{item.sourceLang} → {item.targetLang}</span><span className="text-[9px] font-bold text-slate-300">{new Date(item.timestamp).toLocaleDateString()}</span></div>
                  <p className="text-sm font-bold text-slate-800 line-clamp-2 leading-tight">{item.translated}</p>
                  <div className="mt-3 flex gap-2">
                    <button 
                      onClick={() => { setState(prev => ({ ...prev, sourceText: item.source, translatedText: item.translated, targetLanguage: item.targetLang, isHandwritten: item.isHandwritten })); setOriginalTranslatedText(item.translated); setIsHistoryOpen(false); }} 
                      className="flex-1 py-1.5 bg-blue-50 text-blue-600 rounded-xl text-[10px] font-black hover:bg-blue-100 transition-all"
                    >
                      Restore Translation
                    </button>
                    <button 
                      onClick={() => handleDownloadPDF(item.translated, item.targetLang, `history_${item.id}`)}
                      title="Download PDF"
                      className="p-1.5 bg-red-600 text-white rounded-xl hover:bg-red-700 transition-all"
                    >
                      <FileDigit className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            {state.history.length > 0 && <button onClick={clearHistory} className="m-4 flex items-center justify-center gap-2 py-3 text-red-500 bg-red-50 rounded-xl text-sm font-bold transition-all"><Trash2 className="w-4 h-4" /> Clear All History</button>}
          </div>
        </div>
      )}

      <canvas ref={canvasRef} className="hidden" />
      <style>{`
        @keyframes scan { 0% { top: 0%; opacity: 0; } 10% { opacity: 1; } 90% { opacity: 1; } 100% { top: 100%; opacity: 0; } }
      `}</style>
    </div>
  );
};

export default App;
