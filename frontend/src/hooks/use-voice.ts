import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../lib/resume-api";

// Longest question we record; the recorder stops itself after this.
const MAX_RECORDING_MS = 60_000;
// Matches the backend's per-request cap, so the cut lands on a sentence here.
const MAX_SPEECH_CHARS = 2500;

const RECORDER_TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];

function pickRecorderType() {
  if (typeof MediaRecorder === "undefined") return undefined;
  return RECORDER_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
}

/** Strips markdown symbols that would be read out literally, and trims to a sentence under the cap. */
export function toSpeakableText(text: string) {
  const plain = text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[*_`#>]+/g, "")
    .replace(/^\s*[-•]\s+/gm, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\s+\n/g, "\n")
    .trim();
  if (plain.length <= MAX_SPEECH_CHARS) return plain;
  const cut = plain.slice(0, MAX_SPEECH_CHARS);
  const lastStop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "), cut.lastIndexOf("\n"));
  return lastStop > MAX_SPEECH_CHARS / 2 ? cut.slice(0, lastStop + 1) : cut;
}

export type RecorderState = "idle" | "recording" | "transcribing";
export type PlaybackState = { id: string | number; status: "loading" | "playing" } | null;

/**
 * Voice input (record, then transcribe on the server) and voice output (read
 * a message aloud). `enabled` is false when the server has no ElevenLabs key
 * or the browser can't record, and the UI hides the controls.
 */
export function useVoice({ onTranscript, onError }: { onTranscript: (text: string) => void; onError: (message: string) => void }) {
  const [serverEnabled, setServerEnabled] = useState(false);
  const [recorderState, setRecorderState] = useState<RecorderState>("idle");
  const [elapsedMs, setElapsedMs] = useState(0);
  const [playback, setPlayback] = useState<PlaybackState>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timersRef = useRef<{ tick?: number; stop?: number }>({});
  const discardRef = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const speakAbortRef = useRef<AbortController | null>(null);

  // Keep the latest callbacks without restarting the recorder when they change.
  const onTranscriptRef = useRef(onTranscript);
  const onErrorRef = useRef(onError);
  onTranscriptRef.current = onTranscript;
  onErrorRef.current = onError;

  const browserCanRecord = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && !!pickRecorderType();

  useEffect(() => {
    api.voiceStatus().then((status) => setServerEnabled(status.enabled)).catch(() => setServerEnabled(false));
  }, []);

  const clearTimers = () => {
    window.clearInterval(timersRef.current.tick);
    window.clearTimeout(timersRef.current.stop);
    timersRef.current = {};
  };

  const releaseMic = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  };

  const stopPlayback = useCallback(() => {
    speakAbortRef.current?.abort();
    speakAbortRef.current = null;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setPlayback(null);
  }, []);

  const stopRecording = useCallback(() => {
    clearTimers();
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  }, []);

  const cancelRecording = useCallback(() => {
    discardRef.current = true;
    stopRecording();
  }, [stopRecording]);

  const startRecording = useCallback(async () => {
    if (recorderRef.current?.state === "recording") return;
    stopPlayback();
    const mimeType = pickRecorderType();
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      onErrorRef.current("Microphone access was blocked. Allow it in your browser's site settings to ask by voice.");
      return;
    }
    streamRef.current = stream;
    chunksRef.current = [];
    discardRef.current = false;
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    recorderRef.current = recorder;

    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunksRef.current.push(event.data);
    };
    recorder.onstop = async () => {
      releaseMic();
      recorderRef.current = null;
      const blob = new Blob(chunksRef.current, { type: recorder.mimeType || mimeType || "audio/webm" });
      chunksRef.current = [];
      if (discardRef.current || blob.size === 0) {
        setRecorderState("idle");
        return;
      }
      setRecorderState("transcribing");
      try {
        const { text } = await api.transcribe(blob);
        onTranscriptRef.current(text);
      } catch (caught) {
        onErrorRef.current(caught instanceof Error ? caught.message : "Could not transcribe that recording.");
      } finally {
        setRecorderState("idle");
      }
    };

    recorder.start();
    setRecorderState("recording");
    setElapsedMs(0);
    const startedAt = Date.now();
    timersRef.current.tick = window.setInterval(() => setElapsedMs(Date.now() - startedAt), 250);
    timersRef.current.stop = window.setTimeout(() => stopRecording(), MAX_RECORDING_MS);
  }, [stopPlayback, stopRecording]);

  const speak = useCallback(
    async (id: string | number, text: string) => {
      stopPlayback();
      const speakable = toSpeakableText(text);
      if (!speakable) return;
      const controller = new AbortController();
      speakAbortRef.current = controller;
      setPlayback({ id, status: "loading" });
      try {
        const blob = await api.speak(speakable, controller.signal);
        if (controller.signal.aborted) return;
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audioRef.current = audio;
        audioUrlRef.current = url;
        audio.onended = () => stopPlayback();
        audio.onerror = () => stopPlayback();
        await audio.play();
        setPlayback({ id, status: "playing" });
      } catch (caught) {
        if (controller.signal.aborted) return;
        stopPlayback();
        // Autoplay blocks are silent failures, not something to alarm the user about.
        if (caught instanceof DOMException && caught.name === "NotAllowedError") return;
        onErrorRef.current(caught instanceof Error ? caught.message : "Could not read that aloud.");
      }
    },
    [stopPlayback],
  );

  // Release the mic and stop audio when the page unmounts.
  useEffect(
    () => () => {
      discardRef.current = true;
      clearTimers();
      if (recorderRef.current?.state === "recording") recorderRef.current.stop();
      releaseMic();
      stopPlayback();
    },
    [stopPlayback],
  );

  return {
    canSpeak: serverEnabled,
    canRecord: serverEnabled && browserCanRecord,
    recorderState,
    elapsedMs,
    playback,
    startRecording,
    stopRecording,
    cancelRecording,
    speak,
    stopPlayback,
  };
}
