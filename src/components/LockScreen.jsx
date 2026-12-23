import { useState } from "react";
import { Lock, ArrowRight } from "lucide-react";
import { BrandMark } from "./BrandMark.jsx";
import { FONT_BODY, FONT_DISPLAY, FONT_MONO } from "./theme.js";

export function LockScreen({ t, onUnlock }) {
  const [passcode, setPasscode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    if (!passcode.trim() || submitting) return;
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ passcode: passcode.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Incorrect passcode");
        setPasscode("");
        return;
      }
      onUnlock();
    } catch {
      setError("Could not reach server. Try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={{
        minHeight: "100dvh",
        background: t.bg,
        color: t.text,
        fontFamily: FONT_BODY,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
      }}
    >
      <form
        onSubmit={submit}
        style={{
          width: "100%",
          maxWidth: 360,
          background: t.surface,
          border: `1px solid ${t.border}`,
          borderRadius: 16,
          padding: 26,
          boxShadow: t.shadow,
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <BrandMark t={t} />
          <div
            aria-hidden="true"
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              background: t.surfaceSunken,
              border: `1px solid ${t.border}`,
              display: "grid",
              placeItems: "center",
              color: t.textMuted,
            }}
          >
            <Lock size={16} />
          </div>
        </div>

        <div>
          <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 16, color: t.text }}>
            Enter passcode
          </div>
          <div style={{ fontSize: 12.5, color: t.textMuted, marginTop: 3 }}>
            Unlock your inventory, sales, and business balances.
          </div>
        </div>

        <input
          type="password"
          inputMode="numeric"
          autoComplete="current-password"
          autoFocus
          value={passcode}
          onChange={(e) => {
            setPasscode(e.target.value);
            if (error) setError("");
          }}
          placeholder="••••••"
          aria-label="Passcode"
          style={{
            width: "100%",
            boxSizing: "border-box",
            background: t.surfaceSunken,
            border: `1px solid ${error ? t.negative : t.border}`,
            borderRadius: 10,
            padding: "12px 14px",
            color: t.text,
            fontSize: 16, // 16px prevents iOS Safari auto-zoom on focus
            fontFamily: FONT_MONO,
            letterSpacing: "0.18em",
            textAlign: "center",
            outline: "none",
          }}
        />

        {error && (
          <div role="alert" style={{ fontSize: 12.5, color: t.negative, fontWeight: 600, textAlign: "center" }}>
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting || !passcode.trim()}
          style={{
            width: "100%",
            minHeight: 44,
            borderRadius: 10,
            border: "none",
            background: t.accentStrong,
            color: t.accentContrast,
            fontFamily: FONT_BODY,
            fontSize: 14,
            fontWeight: 700,
            cursor: submitting || !passcode.trim() ? "not-allowed" : "pointer",
            opacity: submitting || !passcode.trim() ? 0.55 : 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
          }}
        >
          {submitting ? "Unlocking…" : <>Unlock <ArrowRight size={15} /></>}
        </button>
      </form>
    </div>
  );
}
