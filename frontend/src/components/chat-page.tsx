import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "@tanstack/react-router";
import { Loader2, Mic, Send, Square, Volume2, X } from "lucide-react";
import { toast } from "sonner";
import { AppLayout, ErrorNote, LoadingState, Mascot, PageHeader, panel, quietButton } from "./resume-app";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { api, type ChatMessage } from "../lib/resume-api";
import { isUnauthorized, useAuth } from "../lib/auth";
import { useVoice, type PlaybackState } from "../hooks/use-voice";
import { MarkdownText } from "./markdown-text";

function ChatBubble({
  message,
  speakable,
  playback,
  onSpeak,
  onStop,
}: {
  message: ChatMessage;
  speakable: boolean;
  playback: PlaybackState;
  onSpeak: () => void;
  onStop: () => void;
}) {
  const mine = message.role === "user";
  const active = playback?.id === message.id ? playback.status : null;
  return (
    <div className={`flex ${mine ? "justify-end" : "justify-start"}`}>
      <div className={`max-w-[85%] rounded-xl px-4 py-3 text-sm ${mine ? "whitespace-pre-wrap bg-brass text-primary-foreground" : "bg-raise text-foreground"}`}>
        {mine ? message.content : <MarkdownText text={message.content} />}
        {speakable && (
          <div className="mt-2 flex justify-end">
            <button
              type="button"
              onClick={active ? onStop : onSpeak}
              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted-foreground transition hover:bg-white/[0.06] hover:text-foreground"
              aria-label={active ? "Stop reading aloud" : "Read this answer aloud"}
            >
              {active === "loading" ? <Loader2 className="size-3.5 animate-spin" /> : active === "playing" ? <Square className="size-3.5" /> : <Volume2 className="size-3.5" />}
              {active === "loading" ? "Preparing…" : active === "playing" ? "Stop" : "Listen"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

const formatElapsed = (ms: number) => {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

export function ChatPage() {
  const { id } = useParams({ strict: false });
  const { handleUnauthorized } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  // Follow new messages only while the reader is at (or near) the bottom, so
  // scrolling up to reread an earlier answer isn't yanked back down.
  const stickToBottom = useRef(true);
  const submitRef = useRef<(spoken?: string) => Promise<void>>(async () => {});
  const voice = useVoice({
    onTranscript: (text) => void submitRef.current(text),
    onError: (message) => {
      toast.error(message, { id: message });
      setError(message);
    },
  });

  useEffect(() => {
    if (!id) return;
    api
      .getChat(id)
      .then(setMessages)
      .catch((caught) => {
        if (isUnauthorized(caught)) {
          handleUnauthorized();
          return;
        }
        setLoadError(caught instanceof Error ? caught.message : "Could not load this conversation.");
      })
      .finally(() => setLoading(false));
  }, [handleUnauthorized, id]);

  useEffect(() => () => abortRef.current?.abort(), []);
  useEffect(() => {
    const box = scrollRef.current;
    if (box && stickToBottom.current) box.scrollTop = box.scrollHeight;
  }, [messages, loading, streaming]);
  const onScroll = () => {
    const box = scrollRef.current;
    if (box) stickToBottom.current = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  };

  // A spoken question gets a spoken answer; typed questions stay silent.
  const submit = async (spoken?: string) => {
    const content = (spoken ?? question).trim();
    if (!id || !content || streaming) return;
    if (spoken === undefined) setQuestion("");
    stickToBottom.current = true;
    setError(null);
    const stamp = Date.now();
    const answerId = `answer-${stamp}`;
    setMessages((current) => [
      ...current,
      { id: `local-${stamp}`, role: "user", content, created_at: new Date().toISOString() },
      { id: answerId, role: "assistant", content: "", created_at: new Date().toISOString() },
    ]);
    const controller = new AbortController();
    abortRef.current = controller;
    setStreaming(true);
    try {
      const answer = await api.streamChat(
        id,
        content,
        (delta) => setMessages((current) => current.map((m) => (m.id === answerId ? { ...m, content: m.content + delta } : m))),
        controller.signal,
      );
      if (spoken !== undefined && answer) void voice.speak(answerId, answer);
    } catch (caught) {
      if (controller.signal.aborted) {
        // The user pressed Stop. The server does not save an interrupted answer.
        setMessages((current) => current.filter((m) => m.id !== answerId || m.content));
        setError("Stopped. That partial answer was not saved to your history.");
      } else {
        const message = caught instanceof Error ? caught.message : "Something went wrong. Please try again.";
        // An expired session gets its own toast from handleUnauthorized.
        if (isUnauthorized(caught)) handleUnauthorized();
        else toast.error(message, { id: message });
        setMessages((current) => current.filter((m) => m.id !== answerId || m.content));
        setError(message);
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  };

  submitRef.current = submit;
  const recording = voice.recorderState === "recording";
  const transcribing = voice.recorderState === "transcribing";

  const waitingForFirstToken = streaming && messages[messages.length - 1]?.content === "";

  return (
    <AppLayout>
      <PageHeader
        eyebrow="Resume assistant"
        title="Ask about this dossier"
        description="A grounded conversation for tailoring, interviewing, and deciding what to improve next."
        actions={
          id ? (
            <Button asChild variant="outline" className={quietButton}>
              <Link to="/resumes/$id" params={{ id }}>Back to dossier</Link>
            </Button>
          ) : undefined
        }
      />
      <section className={`${panel} mt-6 flex h-[calc(100dvh-19rem)] min-h-[380px] flex-col p-4 md:h-[calc(100dvh-17rem)] md:min-h-[460px] md:p-6`}>
        {loading ? (
          <div className="flex flex-1 items-center justify-center"><LoadingState label="Restoring conversation…" /></div>
        ) : loadError ? (
          <ErrorNote message={loadError} />
        ) : (
          <div ref={scrollRef} onScroll={onScroll} className="flex-1 space-y-4 overflow-y-auto overscroll-contain py-2 pr-1" aria-live="polite">
            {messages.length ? (
              messages
                .filter((m) => m.content || m.role === "user")
                .map((message, index, shown) => (
                  <ChatBubble
                    key={message.id}
                    message={message}
                    // Not while this answer is still streaming in.
                    speakable={voice.canSpeak && message.role === "assistant" && !(streaming && index === shown.length - 1)}
                    playback={voice.playback}
                    onSpeak={() => void voice.speak(message.id, message.content)}
                    onStop={voice.stopPlayback}
                  />
                ))
            ) : (
              <div className="flex min-h-56 items-center justify-center text-center md:min-h-80">
                <div>
                  <Mascot size={56} className="mx-auto" />
                  <h2 className="mt-4 font-display text-xl">Your resume is ready to discuss.</h2>
                  <p className="mt-2 max-w-sm text-sm text-muted-foreground">
                    Ask what to tailor for a role, which bullets need proof, or how to prepare for an interview.
                  </p>
                </div>
              </div>
            )}
            {waitingForFirstToken && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <span className="pulse-dot size-1.5 rounded-full bg-brass" />
                <span className="pulse-dot size-1.5 rounded-full bg-brass [animation-delay:150ms]" />
                <span className="pulse-dot size-1.5 rounded-full bg-brass [animation-delay:300ms]" />
                Assistant is thinking…
              </div>
            )}
            <ErrorNote message={error} />
          </div>
        )}
        <form
          className="mt-4 flex gap-2 border-t border-border/60 pt-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          {recording ? (
            <div className="flex h-11 flex-1 items-center gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-3 text-sm" role="status">
              <span className="pulse-dot size-2 rounded-full bg-destructive" />
              Listening… {formatElapsed(voice.elapsedMs)}
              <span className="ml-auto hidden text-xs text-muted-foreground sm:inline">Tap stop when you're done</span>
            </div>
          ) : (
            <Input
              value={transcribing ? "" : question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder={transcribing ? "Transcribing your question…" : "Ask about this resume"}
              disabled={transcribing}
              className="h-11 border-border/70 bg-raise"
            />
          )}
          {voice.canRecord && !streaming && (
            recording ? (
              <>
                <Button type="button" variant="outline" onClick={voice.cancelRecording} className={`h-11 ${quietButton}`} aria-label="Cancel recording">
                  <X />
                </Button>
                <Button type="button" onClick={voice.stopRecording} className="h-11 rounded-lg bg-destructive text-white hover:bg-destructive/90" aria-label="Stop recording and send">
                  <Square />
                </Button>
              </>
            ) : (
              <Button
                type="button"
                variant="outline"
                onClick={() => void voice.startRecording()}
                disabled={transcribing}
                className={`h-11 ${quietButton}`}
                aria-label="Ask by voice"
                title="Ask by voice"
              >
                {transcribing ? <Loader2 className="animate-spin" /> : <Mic />}
              </Button>
            )
          )}
          {recording ? null : streaming ? (
            <Button type="button" variant="outline" onClick={() => abortRef.current?.abort()} className={`h-11 ${quietButton}`} aria-label="Stop generating">
              <Square />
            </Button>
          ) : (
            <Button type="submit" disabled={!question.trim() || transcribing} className="h-11 rounded-lg bg-brass font-semibold text-primary-foreground shadow-[0_10px_30px_-12px_var(--color-brass)] hover:bg-brass-lt" aria-label="Send message">
              <Send />
            </Button>
          )}
        </form>
      </section>
    </AppLayout>
  );
}
