import { lazy, Suspense, useEffect, useState } from "react";
import { useAuth } from "../lib/auth";
import { api } from "../lib/resume-api";

// The ElevenLabs SDK is only downloaded for signed-in users when the server has
// the navigator turned on, and never during server rendering.
const VoiceNavigatorPanel = lazy(() => import("./voice-navigator-panel"));

/**
 * A floating "Voice navigator" button, mounted once in the root route so a
 * conversation keeps going while the agent moves between pages.
 */
export function VoiceNavigator() {
  const { user } = useAuth();
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    if (!user) {
      setEnabled(false);
      return;
    }
    let cancelled = false;
    api
      .voiceStatus()
      .then((status) => {
        if (!cancelled) setEnabled(status.agentEnabled);
      })
      .catch(() => {
        /* the navigator is optional; stay hidden */
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  if (!user || !enabled) return null;
  return (
    <Suspense fallback={null}>
      <VoiceNavigatorPanel firstName={user.name?.trim().split(/\s+/)[0] || "there"} />
    </Suspense>
  );
}
