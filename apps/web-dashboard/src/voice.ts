import { useCallback, useEffect, useRef, useState } from "react";

// Browser voice: Web Speech API for recognition + speechSynthesis for a British English voice.
// Note: in Chrome, recognition audio is processed by the browser vendor's service. For fully local
// recognition use the Windows agent's offline voice engine ("Hey Jarvis" on the PC itself).

const SR: any = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
export const voiceSupported = !!SR;

export function pickVoice(preferred: string | null): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis?.getVoices() ?? [];
  return (
    voices.find((v) => v.name === preferred) ??
    voices.find((v) => v.lang === "en-GB" && /male|daniel|george|arthur|ryan/i.test(v.name)) ??
    voices.find((v) => v.lang === "en-GB") ??
    voices.find((v) => v.lang.startsWith("en")) ??
    null
  );
}

export function useVoice(opts: { onCommand: (text: string) => void; voiceName: string | null }) {
  const [mode, setMode] = useState<"off" | "push" | "wake">("off");
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [interim, setInterim] = useState("");
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [muted, setMuted] = useState(false);
  const [armed, setArmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const level = useRef(0);
  const rec = useRef<any>(null);
  const stream = useRef<MediaStream | null>(null);
  const audioCtx = useRef<AudioContext | null>(null);
  const armedUntil = useRef(0);
  const armTimer = useRef<number | null>(null);
  const restartTimer = useRef<number | null>(null);
  const onCommand = useRef(opts.onCommand);
  onCommand.current = opts.onCommand;
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const stopMic = useCallback(() => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    void audioCtx.current?.close().catch(() => {});
    audioCtx.current = null;
    setAnalyser(null);
    level.current = 0;
  }, []);

  const startMic = useCallback(async () => {
    if (stream.current) return;
    const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    stream.current = s;
    const ctx = new AudioContext();
    audioCtx.current = ctx;
    const src = ctx.createMediaStreamSource(s);
    const a = ctx.createAnalyser();
    a.fftSize = 512;
    src.connect(a);
    setAnalyser(a);
    const buf = new Uint8Array(a.fftSize);
    const loop = () => {
      if (!stream.current) return;
      a.getByteTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += ((v - 128) / 128) ** 2;
      level.current = Math.min(1, Math.sqrt(sum / buf.length) * 4);
      requestAnimationFrame(loop);
    };
    loop();
  }, []);

  const stop = useCallback(() => {
    setMode("off");
    modeRef.current = "off";
    armedUntil.current = 0;
    setArmed(false);
    if (armTimer.current !== null) clearTimeout(armTimer.current);
    armTimer.current = null;
    if (restartTimer.current !== null) clearTimeout(restartTimer.current);
    restartTimer.current = null;
    try { rec.current?.abort(); } catch { /* ignore */ }
    rec.current = null;
    setListening(false);
    setInterim("");
    stopMic();
  }, [stopMic]);

  const start = useCallback(async (m: "push" | "wake") => {
    if (!SR) throw new Error("Speech recognition is not supported in this browser. Try Chrome or Edge.");
    if (rec.current) stop();
    setError(null);
    window.speechSynthesis?.cancel(); // audio interruption: talking over JARVIS stops it
    try { await startMic(); } catch (e: any) {
      setError("Microphone access failed. Allow this website to use your microphone in browser settings.");
      throw e;
    }
    const r = new SR();
    r.lang = "en-GB";
    r.interimResults = true;
    r.continuous = m === "wake";
    r.onresult = (e: any) => {
      let finalText = "", interimText = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) finalText += t; else interimText += t;
      }
      setInterim(interimText);
      if (!finalText) return;
      const text = finalText.trim();
      if (m === "push") { onCommand.current(text); return; }
      if (/^(jarvis\s+)?(stop|stop talking|be quiet)$/i.test(text)) { window.speechSynthesis?.cancel(); return; }
      const wake = /^(?:(?:hey|ok|okay)\s+)?jarvis(?:[,.!\s]+|$)(.*)$/i.exec(text);
      if (wake) {
        armedUntil.current = Date.now() + 12_000;
        setArmed(true);
        if (armTimer.current !== null) clearTimeout(armTimer.current);
        armTimer.current = window.setTimeout(() => { armedUntil.current = 0; setArmed(false); }, 12_000);
        // Short local acknowledgement; no spoken TTS echo to trigger false commands.
        const ctx = audioCtx.current;
        if (ctx) {
          void ctx.resume().then(() => {
            const oscillator = ctx.createOscillator();
            const volume = ctx.createGain();
            oscillator.type = "sine"; oscillator.frequency.value = 780;
            volume.gain.setValueAtTime(0.0001, ctx.currentTime);
            volume.gain.exponentialRampToValueAtTime(0.085, ctx.currentTime + 0.015);
            volume.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.18);
            oscillator.connect(volume); volume.connect(ctx.destination);
            oscillator.start(); oscillator.stop(ctx.currentTime + 0.19);
          }).catch(() => {});
        }
        if (wake[1].trim().length > 1) {
          armedUntil.current = 0;
          setArmed(false);
          if (armTimer.current !== null) clearTimeout(armTimer.current);
          onCommand.current(wake[1].trim());
        }
        return;
      }
      // A separate utterance after "Hey Jarvis" is the actual command.
      if (armedUntil.current > Date.now() && text.length > 1) {
        armedUntil.current = 0;
        setArmed(false);
        if (armTimer.current !== null) clearTimeout(armTimer.current);
        onCommand.current(text);
      } else if (armedUntil.current && armedUntil.current <= Date.now()) {
        armedUntil.current = 0;
        setArmed(false);
      }
    };
    r.onstart = () => setListening(true);
    r.onend = () => {
      setListening(false);
      setInterim("");
      if (modeRef.current === "wake" && rec.current === r) {
        // Chrome raises InvalidStateError if start() is called synchronously inside onend.
        restartTimer.current = window.setTimeout(() => {
          restartTimer.current = null;
          if (modeRef.current === "wake" && rec.current === r) try { r.start(); } catch { setError("Voice recognition stopped. Toggle Hey Jarvis to retry."); }
        }, 350);
      }
      else if (modeRef.current === "push") { setMode("off"); stopMic(); }
    };
    r.onerror = (e: any) => {
      if (["not-allowed", "service-not-allowed", "audio-capture"].includes(e.error)) {
        setError("Voice recognition needs microphone permission. Enable it in this site's browser permissions.");
        stop();
      } else if (e.error === "network") {
        setError("Browser speech recognition is unavailable. Check the connection or use offline Hey Jarvis on your PC.");
        stop();
      }
    };
    rec.current = r;
    modeRef.current = m;
    setMode(m);
    try { r.start(); } catch (e) { stop(); throw e; }
  }, [startMic, stop, stopMic]);

  const speak = useCallback((text: string) => {
    if (muted || !window.speechSynthesis) return;
    const clean = text.replace(/[`*_#>]/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\s+/g, " ").trim().slice(0, 500);
    if (!clean) return;
    const u = new SpeechSynthesisUtterance(clean);
    const v = pickVoice(opts.voiceName);
    if (v) u.voice = v;
    u.lang = v?.lang ?? "en-GB";
    u.rate = 1.0;
    u.pitch = 0.92;
    u.onstart = () => setSpeaking(true);
    u.onend = u.onerror = () => setSpeaking(false);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  }, [muted, opts.voiceName]);

  useEffect(() => () => stop(), [stop]);

  return { mode, listening, speaking, interim, armed, error, analyser, level, start, stop, speak, muted, setMuted };
}
