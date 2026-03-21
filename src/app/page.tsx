'use client';

import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import { useEffect, useRef, useState } from 'react';
import SimulationCanvas from '@/components/SimulationCanvas';

const USER_ID = 'parth-001';

type MasteryItem = {
  topic: string;
  understanding_score: number;
  misconceptions: string[];
  last_source: string;
};

type Simulation = { concept: string; sketchCode: string };

// ── helpers ───────────────────────────────────────────────────────────────

function scoreBar(s: number) {
  return s < 40 ? 'bg-red-500' : s < 70 ? 'bg-yellow-500' : 'bg-green-500';
}
function scoreText(s: number) {
  return s < 40 ? 'text-red-400' : s < 70 ? 'text-yellow-400' : 'text-green-400';
}
function levelLabel(s: number) {
  return s < 40 ? 'heard of it' : s < 70 ? 'can explain' : 'can apply';
}

/**
 * Extract a named-tool result from a message part.
 * AI SDK v6 uses  type: 'tool-<name>'  with  state / output  fields.
 * Falls back to the legacy  type: 'tool-invocation'  format just in case.
 */
function extractToolOutput(part: any, toolName: string): any | null {
  // v6 static tool part  (type = "tool-<toolName>")
  if (part.type === `tool-${toolName}` && part.state === 'output-available') {
    return part.output ?? null;
  }
  // v6 dynamic tool part
  if (part.type === 'dynamic-tool' && part.toolName === toolName && part.state === 'output-available') {
    return part.output ?? null;
  }
  // legacy fallback
  if (part.type === 'tool-invocation' && part.toolInvocation?.toolName === toolName) {
    return part.toolInvocation?.result ?? null;
  }
  return null;
}

function getLatestToolOutput(messages: any[], toolName: string): any | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    for (const part of (messages[i].parts ?? [])) {
      const out = extractToolOutput(part, toolName);
      if (out) return out;
    }
  }
  return null;
}

// ── starter prompts ────────────────────────────────────────────────────────

const STARTER_PROMPTS = [
  'Show me projectile motion',
  'Visualise SHM with a spring',
  "Newton's 2nd law on an incline",
  'Circular motion and centripetal force',
  'Wave superposition',
  'Electric field between two charges',
];

// ── component ─────────────────────────────────────────────────────────────

export default function Home() {
  const [mastery, setMastery] = useState<MasteryItem[]>([]);
  const [currentSim, setCurrentSim] = useState<Simulation | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [pasteModal, setPasteModal] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [ingesting, setIngesting] = useState(false);
  const [ingestResult, setIngestResult] = useState<{ topic: string; score: number }[] | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const [input, setInput] = useState('');

  const { messages, sendMessage, status, error } = useChat({
    transport: new DefaultChatTransport({ api: '/api/chat', body: { userId: USER_ID } }),
  });
  const isLoading = status === 'streaming' || status === 'submitted';

  // ── mastery ──────────────────────────────────────────────────────────────

  const loadMastery = async () => {
    const res = await fetch(`/api/mastery?userId=${USER_ID}`);
    const data = await res.json();
    setMastery(data.mastery ?? []);
  };
  useEffect(() => { loadMastery(); }, []);
  useEffect(() => {
    if (messages.at(-1)?.role === 'assistant') loadMastery();
  }, [messages]);

  // ── auto-scroll ───────────────────────────────────────────────────────────

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // ── extract latest simulation + suggestions ───────────────────────────────

  useEffect(() => {
    const sim = getLatestToolOutput(messages, 'generateSimulation');
    if (sim?.sketchCode) setCurrentSim({ concept: sim.concept ?? '', sketchCode: sim.sketchCode });

    const qs = getLatestToolOutput(messages, 'suggestQuestions');
    if (qs?.questions?.length) setSuggestions(qs.questions);
    else if (!sim) setSuggestions([]);   // clear suggestions when no sim
  }, [messages]);

  // ── send a message, attaching current simulation as context ──────────────

  const send = (text: string) => {
    if (!text.trim() || isLoading) return;
    sendMessage(
      { text },
      {
        body: {
          currentSimConcept: currentSim?.concept,
          currentSimCode: currentSim?.sketchCode,
        },
      }
    );
    setSuggestions([]);   // clear while waiting for new ones
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    send(input);
    setInput('');
  };

  // ── paste / PDF ingestion ─────────────────────────────────────────────────

  const handlePasteSubmit = async () => {
    if (!pasteText.trim()) return;
    setIngesting(true);
    const res = await fetch('/api/ingest/notebooklm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: USER_ID, transcript: pasteText }),
    });
    const data = await res.json();
    setPasteText('');
    setIngesting(false);
    if (data.concepts?.length) setIngestResult(data.concepts);
    else setPasteModal(false);
    await loadMastery();
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIngesting(true);
    const form = new FormData();
    form.append('userId', USER_ID);
    form.append('file', file);
    await fetch('/api/ingest/pdf', { method: 'POST', body: form });
    setIngesting(false);
    await loadMastery();
    e.target.value = '';
  };

  // ── derive overall level label for badge ─────────────────────────────────

  const overallLevel = mastery.length === 0 ? 'beginner' : (() => {
    const avg = mastery.reduce((s, m) => s + m.understanding_score, 0) / mastery.length;
    return avg < 35 ? 'beginner' : avg < 65 ? 'intermediate' : 'advanced';
  })();

  // ─────────────────────────────────────────────────────────────────────────

  return (
    <div className="flex h-screen bg-zinc-950 text-zinc-100 overflow-hidden">

      {/* ── LEFT: Knowledge Profile ─────────────────────────────── */}
      <aside className="w-52 flex-shrink-0 border-r border-zinc-800 flex flex-col overflow-hidden">
        <div className="p-3 border-b border-zinc-800">
          <h2 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">Knowledge Profile</h2>
          <p className="text-xs text-zinc-600 mt-0.5">{USER_ID}</p>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
          {mastery.length === 0 && (
            <p className="text-xs text-zinc-600 mt-6 text-center px-2 leading-relaxed">
              Paste notes or ask a question to build your profile
            </p>
          )}
          {mastery.map((item) => (
            <div key={item.topic} className="bg-zinc-900 rounded-lg p-2">
              <div className="flex items-center justify-between mb-1 gap-1">
                <span className="text-xs text-zinc-300 leading-tight truncate">{item.topic}</span>
                <span className={`text-xs font-bold flex-shrink-0 ${scoreText(item.understanding_score)}`}>
                  {item.understanding_score}
                </span>
              </div>
              <div className="w-full bg-zinc-800 rounded-full h-1">
                <div
                  className={`h-1 rounded-full transition-all duration-500 ${scoreBar(item.understanding_score)}`}
                  style={{ width: `${item.understanding_score}%` }}
                />
              </div>
              <div className="flex items-center justify-between mt-1">
                <span className="text-xs text-zinc-600">{levelLabel(item.understanding_score)}</span>
                {item.understanding_score < 50 && (
                  <button
                    className="text-xs text-blue-400 hover:text-blue-300"
                    onClick={() => { setInput(`Visualise ${item.topic}`); }}
                  >
                    visualise →
                  </button>
                )}
              </div>
              {item.misconceptions?.length > 0 && (
                <p className="mt-1 text-xs text-amber-500/60 leading-tight">⚠ {item.misconceptions[0]}</p>
              )}
            </div>
          ))}
        </div>

        <div className="p-2 border-t border-zinc-800 space-y-1.5">
          {ingesting && <p className="text-xs text-zinc-500 text-center">Processing…</p>}
          <button
            onClick={() => { setIngestResult(null); setPasteModal(true); }}
            className="w-full text-xs bg-zinc-800 hover:bg-zinc-700 rounded-lg px-2 py-1.5 text-zinc-400"
          >
            Paste Notes
          </button>
          <label className="w-full text-xs bg-zinc-800 hover:bg-zinc-700 rounded-lg px-2 py-1.5 text-zinc-400 cursor-pointer block text-center">
            Upload PDF
            <input type="file" accept=".pdf" className="hidden" onChange={handlePdfUpload} />
          </label>
        </div>
      </aside>

      {/* ── CENTER: Live Simulation ──────────────────────────────── */}
      <section className="flex-1 flex flex-col overflow-hidden min-w-0">
        {/* header */}
        <div className="flex-shrink-0 px-4 py-2.5 border-b border-zinc-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-sm font-semibold text-zinc-200 truncate">
              {currentSim ? currentSim.concept : 'Physics Synapse'}
            </h1>
            <p className="text-xs text-zinc-600 truncate">
              {currentSim
                ? 'Live simulation — driven by real physics equations'
                : 'Ask anything to generate a live simulation'}
            </p>
          </div>
          {currentSim && (
            <span className="flex-shrink-0 text-xs bg-blue-900/40 text-blue-300 border border-blue-800/50 rounded px-2 py-0.5">
              {overallLevel}
            </span>
          )}
        </div>

        {/* simulation or empty state */}
        <div className="flex-1 relative overflow-hidden">
          {currentSim ? (
            <SimulationCanvas key={currentSim.sketchCode} sketchCode={currentSim.sketchCode} />
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 px-6">
              <div className="text-center">
                <div className="text-5xl mb-3 opacity-10 select-none">⚛</div>
                <p className="text-zinc-500 text-sm font-medium">Your live simulation appears here</p>
                <p className="text-zinc-600 text-xs mt-1">
                  Real physics equations · vector arrows · adaptive to your level
                </p>
              </div>
              <div className="flex flex-wrap gap-2 justify-center max-w-lg">
                {STARTER_PROMPTS.map(q => (
                  <button
                    key={q}
                    onClick={() => send(q)}
                    className="text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-zinc-700 rounded-full px-3 py-1.5 text-zinc-400 hover:text-zinc-200 transition-colors"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

            {/* generating overlay */}
          {isLoading && !currentSim && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2">
              <div className="bg-zinc-900/90 border border-zinc-800 rounded-full px-4 py-2 text-xs text-zinc-400 flex items-center gap-2">
                <span className="inline-block w-2 h-2 rounded-full bg-blue-400 animate-pulse" />
                Generating simulation…
              </div>
            </div>
          )}

        </div>
      </section>

      {/* ── RIGHT: Chat & Q&A ───────────────────────────────────── */}
      <aside className="w-80 flex-shrink-0 border-l border-zinc-800 flex flex-col overflow-hidden">
        <div className="flex-shrink-0 px-4 py-2.5 border-b border-zinc-800">
          <h2 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">
            {currentSim ? `Ask about: ${currentSim.concept}` : 'Explanation'}
          </h2>
        </div>

        {/* messages */}
        <div className="flex-1 overflow-y-auto p-3 space-y-3 min-h-0">
          {messages.length === 0 && (
            <p className="text-xs text-zinc-600 mt-6 text-center leading-relaxed">
              Ask about any physics topic — explanations and simulations adapt to your knowledge level
            </p>
          )}

          {messages.map((message) => {
            // Only render text parts; simulations go to the center panel
            const textParts = ((message as any).parts ?? []).filter((p: any) => p.type === 'text');
            const audio = (() => {
              for (const p of ((message as any).parts ?? [])) {
                const out = extractToolOutput(p, 'narrateExplanation');
                if (out?.audioBase64) return out.audioBase64 as string;
              }
              return null;
            })();

            if (message.role === 'user') {
              const text = (message as any).parts?.find((p: any) => p.type === 'text')?.text
                ?? (message as any).content ?? '';
              return (
                <div key={message.id} className="flex justify-end">
                  <div className="bg-blue-600 text-white rounded-2xl rounded-tr-sm px-3 py-2 text-xs leading-relaxed max-w-[85%]">
                    {String(text)}
                  </div>
                </div>
              );
            }

            if (textParts.length === 0 && !audio) return null;

            return (
              <div key={message.id} className="space-y-1.5">
                {textParts.length > 0 && (
                  <div className="bg-zinc-900 rounded-2xl rounded-tl-sm px-3 py-2.5 text-xs text-zinc-300 leading-relaxed">
                    {textParts.map((p: any, i: number) => <span key={i}>{p.text}</span>)}
                  </div>
                )}
                {audio && (
                  <button
                    onClick={() => new Audio(`data:audio/mpeg;base64,${audio}`).play()}
                    className="text-xs text-zinc-500 hover:text-zinc-300 flex items-center gap-1.5 pl-1 transition-colors"
                  >
                    ▶ Play narration
                  </button>
                )}
              </div>
            );
          })}

          {isLoading && (
            <div className="flex items-center gap-2 text-xs text-zinc-500 pl-1">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse" />
              Generating…
            </div>
          )}

          {error && (
            <div className="bg-red-900/20 border border-red-900/40 rounded-xl px-3 py-2 text-xs text-red-400">
              Something went wrong. Try again.
            </div>
          )}

          <div ref={chatEndRef} />
        </div>

        {/* follow-up question chips */}
        {suggestions.length > 0 && !isLoading && (
          <div className="flex-shrink-0 px-3 py-2 border-t border-zinc-800/60 space-y-1.5">
            <p className="text-xs text-zinc-600">Ask about this simulation:</p>
            {suggestions.map((q, i) => (
              <button
                key={i}
                onClick={() => send(q)}
                className="w-full text-left text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-zinc-700 rounded-lg px-3 py-2 text-zinc-400 hover:text-zinc-200 transition-colors leading-relaxed"
              >
                {q}
              </button>
            ))}
          </div>
        )}

        {/* input */}
        <form onSubmit={handleSubmit} className="flex-shrink-0 p-3 border-t border-zinc-800 flex gap-2">
          <input
            value={input}
            onChange={e => setInput(e.target.value)}
            placeholder={currentSim ? `Ask about ${currentSim.concept}…` : 'Ask about any physics topic…'}
            className="flex-1 bg-zinc-900 rounded-xl px-3 py-2 text-xs text-zinc-200 placeholder-zinc-600 outline-none focus:ring-1 focus:ring-zinc-700 min-w-0"
          />
          <button
            type="submit"
            disabled={isLoading || !input.trim()}
            className="flex-shrink-0 bg-blue-600 hover:bg-blue-500 disabled:opacity-30 rounded-xl px-3 py-2 text-xs font-medium transition-colors"
          >
            →
          </button>
        </form>
      </aside>

      {/* ── PASTE MODAL ──────────────────────────────────────────── */}
      {pasteModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl w-full max-w-lg p-5 space-y-3">
            {ingestResult ? (
              <>
                <h3 className="text-sm font-semibold text-zinc-200">Profile updated</h3>
                <p className="text-xs text-zinc-500">
                  Gemini extracted {ingestResult.length} concept{ingestResult.length !== 1 ? 's' : ''} from your notes:
                </p>
                <div className="space-y-1.5 max-h-64 overflow-y-auto">
                  {ingestResult.map(c => (
                    <div key={c.topic} className="flex items-center justify-between bg-zinc-800 rounded-lg px-3 py-2">
                      <span className="text-xs text-zinc-200">{c.topic}</span>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-zinc-500">{levelLabel(c.score)}</span>
                        <span className={`text-xs font-bold ${scoreText(c.score)}`}>{c.score}</span>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex justify-end">
                  <button
                    onClick={() => { setIngestResult(null); setPasteModal(false); }}
                    className="bg-blue-600 hover:bg-blue-500 rounded-lg px-4 py-2 text-xs font-medium"
                  >
                    Start visualising →
                  </button>
                </div>
              </>
            ) : (
              <>
                <h3 className="text-sm font-semibold text-zinc-200">Paste Study Notes</h3>
                <p className="text-xs text-zinc-500">
                  Paste anything — NotebookLM overview, WhatsApp messages, lecture notes.
                  Gemini reads your level and calibrates the simulations.
                </p>
                <textarea
                  value={pasteText}
                  onChange={e => setPasteText(e.target.value)}
                  placeholder="Paste notes here…"
                  rows={8}
                  className="w-full bg-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-200 placeholder-zinc-600 outline-none focus:ring-1 focus:ring-zinc-700 resize-none"
                />
                <div className="flex gap-2 justify-end">
                  <button onClick={() => setPasteModal(false)} className="text-xs text-zinc-500 hover:text-zinc-300 px-3 py-2">
                    Cancel
                  </button>
                  <button
                    onClick={handlePasteSubmit}
                    disabled={ingesting || !pasteText.trim()}
                    className="bg-blue-600 hover:bg-blue-500 disabled:opacity-30 rounded-lg px-4 py-2 text-xs font-medium"
                  >
                    {ingesting ? 'Analysing…' : 'Build Profile'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
