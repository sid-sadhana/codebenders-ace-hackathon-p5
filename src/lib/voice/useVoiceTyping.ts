"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Voice typing with the browser's built-in speech recognition (Chrome, Edge,
 * Safari). Listens in Telugu or English, streams words as they are heard,
 * and stops on demand. No audio is stored by the app.
 */

type RecognitionResult = { isFinal: boolean; 0: { transcript: string } };
type RecognitionEvent = { resultIndex: number; results: ArrayLike<RecognitionResult> };
type RecognitionErrorEvent = { error: string };

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type RecognitionCtor = new () => Recognition;

export type VoiceError = "voice_unsupported" | "voice_denied";

const SPEECH_LANG = { te: "te-IN", en: "en-IN" } as const;

function getRecognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

type Options = {
  lang: "te" | "en";
  /** Text in the box when listening starts; speech is appended to it. */
  getBaseText: () => string;
  /** Called with the full text to show (base + heard so far). */
  onText: (text: string) => void;
  onError: (error: VoiceError) => void;
};

export function useVoiceTyping({ lang, getBaseText, onText, onError }: Options) {
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<Recognition | null>(null);
  const committedRef = useRef("");
  const handlers = useRef({ getBaseText, onText, onError });
  handlers.current = { getBaseText, onText, onError };

  const stop = useCallback(() => {
    recognitionRef.current?.stop();
  }, []);

  const start = useCallback(() => {
    const Ctor = getRecognitionCtor();
    if (!Ctor) {
      handlers.current.onError("voice_unsupported");
      return;
    }
    const recognition = new Ctor();
    recognition.lang = SPEECH_LANG[lang];
    recognition.continuous = true;
    recognition.interimResults = true;
    committedRef.current = handlers.current.getBaseText();

    const join = (a: string, b: string) => (a && b ? `${a.replace(/\s+$/, "")} ${b.trim()}` : `${a}${b.trim()}`);

    recognition.onresult = (event) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const transcript = result[0].transcript;
        if (result.isFinal) committedRef.current = join(committedRef.current, transcript);
        else interim = join(interim, transcript);
      }
      handlers.current.onText(join(committedRef.current, interim));
    };
    recognition.onerror = (event) => {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        handlers.current.onError("voice_denied");
      }
    };
    recognition.onend = () => {
      handlers.current.onText(committedRef.current);
      recognitionRef.current = null;
      setListening(false);
    };

    recognitionRef.current = recognition;
    setListening(true);
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setListening(false);
    }
  }, [lang]);

  const toggle = useCallback(() => {
    if (recognitionRef.current) stop();
    else start();
  }, [start, stop]);

  // Never leave the microphone on when the page goes away.
  useEffect(() => () => recognitionRef.current?.abort(), []);

  return { listening, toggle, stop };
}

/** Option+V on Mac, Alt+V elsewhere. Uses the physical key so Mac's "√" doesn't matter. */
export function isVoiceHotkey(event: KeyboardEvent): boolean {
  return event.altKey && !event.metaKey && !event.ctrlKey && !event.shiftKey && event.code === "KeyV";
}
