import { streamText, generateText, tool, convertToModelMessages } from 'ai';
import { google } from '@ai-sdk/google';
import { z } from 'zod';
import { getUserMastery, buildMasteryPrompt, getOverallLevel } from '@/lib/mastery';

// ─────────────────────────────────────────────────────────────────────────────
// Physics simulation code-generation prompt.
// Passed to a dedicated generateText call so it has its own token budget.
// The main conversation model only receives/produces short text.
// ─────────────────────────────────────────────────────────────────────────────
function buildSketchPrompt(
  concept: string,
  physicsToShow: string,
  level: string,
  existingCode: string | null
): string {
  const modifyNote = existingCode
    ? `You are MODIFYING an existing simulation to answer a follow-up question.
Existing code:
\`\`\`js
${existingCode}
\`\`\`
Keep the same style. Only change what is needed to answer the new question.
`
    : '';

  return `${modifyNote}Generate a p5.js physics simulation. Output ONLY raw JavaScript — no markdown fences, no prose, no comments.

━━━ TASK ━━━
Concept : ${concept}
Animate  : ${physicsToShow}
Level    : ${level}

━━━ MANDATORY BOILERPLATE ━━━
var t = 0;
// declare all physics variables here (mass, velocity, angle, etc.)
function setup() {
  createCanvas(windowWidth, windowHeight);
  textFont('monospace');
}
function draw() {
  background(10, 10, 18);
  pgrid();
  t += 0.016;
  // update physics
  // draw objects, vectors, labels
  pinfo([...readouts...], 10, 10);
}
function windowResized() { resizeCanvas(windowWidth, windowHeight); }

━━━ PRE-LOADED HELPERS (never redefine) ━━━
pgrid()                             — grid + centre axes
pvec(ox,oy, vx,vy, r,g,b, lbl)     — vector arrow + label
plabel(text, x, y, sz?)             — white HUD text
pinfo(lines[], x, y)                — translucent info box
pdot(x, y, r,g,b, rad?)             — filled circle
ptrack(pts[], r,g,b, alpha?)        — motion trail, pts=[{x,y}]
parc(cx,cy, r, a1,a2, R,G,B, lbl?) — angle arc indicator

━━━ COLOUR CONVENTIONS ━━━
Gravity / weight  pvec(…, 255, 80,  80,  "Fg")
Normal force      pvec(…,  80, 220, 120, "N")
Velocity          pvec(…,  80, 180, 255, "v")
Acceleration      pvec(…, 255, 180,  50, "a")
Friction          pvec(…, 200,  80, 255, "f")
Spring force      pvec(…, 255, 200,  80, "Fs")
Electric force    pvec(…,  80, 220, 255, "E")
Magnetic force    pvec(…, 220,  80, 255, "B")
Moving object     pdot(x, y, 80, 180, 255, 14)
Fixed / wall      fill(60,60,90); rect(…)

━━━ LEVEL RULES ━━━
beginner     : one moving object, plain-English labels ("gravity pulls it down"),
               NO equations on canvas, large dot (radius 18), slow animation
intermediate : pvec for every force, governing equation as plabel text,
               pinfo readouts for ≥3 quantities, moderate speed
advanced     : multiple interacting bodies, derived quantities (energy, momentum),
               phase-space or energy bar chart in corner if relevant

━━━ COMPLETE PHYSICS REFERENCE ━━━

── KINEMATICS / PROJECTILE MOTION ─────────────────────────────────
  Scale: 40 px = 1 m is comfortable on screen
  x(t)  = x0 + vx·t
  y(t)  = y0 + vy0·t + 0.5·g·t²     (positive y = down in canvas)
  vy(t) = vy0 + g·t
  vx    = v0·cos(θ),  vy0 = -v0·sin(θ)  (launch upward → negative vy)
  Range = v0²·sin(2θ) / g
  Max H = v0²·sin²(θ) / (2g)
  Typical: v0=15–20 m/s, θ=45°, g=9.8
  Trail with ptrack; velocity vector decomposed into vx (blue) and vy (red)
  Show angle arc with parc

── SIMPLE HARMONIC MOTION ─────────────────────────────────────────
  x(t) = A·cos(ω·t)
  v(t) = -A·ω·sin(ω·t)
  a(t) = -A·ω²·cos(ω·t) = -ω²·x
  Spring: ω = sqrt(k/m),  F = -k·x  (k=20, m=1 typical)
  Pendulum: ω = sqrt(g/L), L=1.5 m typical, use small-angle approx or exact
  Energy: KE=0.5·m·v², PE=0.5·k·x²,  total E = 0.5·k·A² (constant)
  Show equilibrium marker, spring zigzag, restoring force vector (red)
  Energy bar chart (two coloured rects) in corner for advanced

── NEWTON'S LAWS / INCLINED PLANE ─────────────────────────────────
  N = m·g·cos(θ)
  Fg_parallel = m·g·sin(θ)     (red, down the slope)
  f_kinetic = μk·N              (purple, opposing motion)
  a = g·(sin(θ) − μk·cos(θ))
  Draw incline as a line; block as a rect rotated to angle θ
  FBD: draw all 4 vectors (Fg, N, f, a) at the block centre
  Typical: m=5 kg, θ=30°, μk=0.2, g=9.8

── CIRCULAR / ORBITAL MOTION ──────────────────────────────────────
  v = ω·r,   ac = v²/r = ω²·r   (centripetal, toward centre)
  Fc = m·ac   (red, inward)
  T = 2π/ω
  Draw orbit circle (dim stroke); pvec for centripetal force and velocity
  For satellite: v = sqrt(G·M/r), but use numerical values
  Typical: r=150px, ω=1.5 rad/s

── MOMENTUM & COLLISIONS ───────────────────────────────────────────
  p = m·v   (conserved in all collisions)
  Elastic 1D:
    v1' = ((m1−m2)·v1 + 2·m2·v2) / (m1+m2)
    v2' = ((m2−m1)·v2 + 2·m1·v1) / (m1+m2)
  Perfectly inelastic: v' = (m1·v1 + m2·v2)/(m1+m2)
  Show momentum arrows (blue, proportional to m·v) above each ball
  Show KE before/after for elastic; show KE loss for inelastic

── ROTATIONAL DYNAMICS ─────────────────────────────────────────────
  τ = r × F = I·α
  α = τ / I
  ω(t) = ω0 + α·t
  θ(t) = θ0 + ω0·t + 0.5·α·t²
  Moments of inertia: rod about end = (1/3)mL², disc = (1/2)mr²
  Draw pivot, rotating body, force arrow showing torque arm
  Show angular velocity arc (parc) and angular acceleration

── WAVES & SUPERPOSITION ───────────────────────────────────────────
  y(x,t) = A·sin(2π·f·t − 2π·x/λ)    propagating wave
  Standing: y(x,t) = 2A·sin(kx)·cos(ωt)   k=2π/λ
  Superposition: draw wave1 (blue), wave2 (red), sum (yellow) separately
  Label λ (wavelength), A (amplitude), nodes/antinodes
  Typical: A=60px, f=0.5Hz, λ=200px
  Loop x from 0 to width in steps of 3 using beginShape/vertex/endShape

── THERMODYNAMICS / KINETIC THEORY ─────────────────────────────────
  Ideal gas: PV = nRT  →  P = nRT/V
  KE_avg = (3/2)·k_B·T,   v_rms = sqrt(3·k_B·T/m)
  Animate particles as dots bouncing in a box (elastic walls)
  Color by speed (blue=slow, red=fast using map(speed, 0, vmax, 0, 255))
  Show pressure as collision rate on walls; show temperature as avg KE
  Typical: 30–60 particles in a 400×300 box

── ELECTRIC FIELDS ─────────────────────────────────────────────────
  E = k·q / r²    (k = 8.99e9, but use normalised units on screen)
  F = q·E   (on test charge)
  Use screen-space: E ∝ 1/r² with a cap to avoid singularity
  Draw field lines: shoot rays from each charge, follow E direction
  Positive charge: red circle; negative charge: blue circle
  Show equipotential rings (dim circles) for advanced

── MAGNETIC FIELDS & LORENTZ FORCE ─────────────────────────────────
  F = q·(v × B)   (perpendicular to both v and B)
  For B out of screen (dot): particle moves in circle
  r = m·v / (q·B)
  Show ⊙ or ⊗ symbols for B direction
  Circular orbit: update vx and vy each step using rotation by ω·dt
    where ω = q·B/m

── OPTICS / SNELL'S LAW ────────────────────────────────────────────
  n1·sin(θ1) = n2·sin(θ2)
  Typical: n1=1.0 (air), n2=1.5 (glass)
  Draw interface as a horizontal line; incident ray, refracted ray, normal
  Show angle arcs with parc
  Total internal reflection when sin(θ2) > 1

━━━ VISUAL QUALITY CHECKLIST ━━━
✓ pgrid() called at start of draw()
✓ Every force on every object has its own pvec() with label
✓ pinfo() shows ≥3 live numerical readouts (with nf() for formatting)
✓ Motion trail (ptrack) for any object that moves over time
✓ parc() for any angle that matters
✓ Object resets smoothly when it leaves screen (no abrupt jumps)
✓ Simulation uses width/height (not hardcoded pixels) for responsiveness

Output ONLY the JavaScript. Start with variable declarations.`;
}

// ─────────────────────────────────────────────────────────────────────────────

export async function POST(req: Request) {
  const body = await req.json();
  const { messages, userId, currentSimConcept, currentSimCode } = body;

  if (!userId) {
    return Response.json({ error: 'userId is required' }, { status: 400 });
  }

  const mastery = await getUserMastery(userId);
  const masteryPrompt = buildMasteryPrompt(mastery);
  const level = getOverallLevel(mastery);
  const modelMessages = await convertToModelMessages(messages);

  const lastUserText = messages
    .filter((m: any) => m.role === 'user')
    .at(-1)
    ?.parts?.find((p: any) => p.type === 'text')?.text ?? '';

  const activeSimContext = (currentSimConcept && currentSimCode)
    ? `\nACTIVE SIMULATION ON SCREEN: "${currentSimConcept}"
The student is asking a follow-up question about this simulation.
Call generateSimulation with an updated physicsToShow that directly addresses their question.
The simulation engine will modify the existing sketch to answer it.\n`
    : '';

  const result = streamText({
    model: google('gemini-2.5-flash'),
    system: `You are Physics Synapse — an adaptive physics visualisation tutor.
${activeSimContext}
STUDENT PROFILE:
${masteryPrompt}
LEVEL: ${level}

For EVERY response:
1. Give a 2-3 sentence explanation calibrated to the student's level.
2. Call generateSimulation — mandatory, no exceptions.
3. Call suggestQuestions with 3 follow-up questions specific to what's shown.

CALIBRATION:
  beginner     — analogies, no equations, simple description
  intermediate — name the forces, reference the equation, describe vectors
  advanced     — use precise physics language, mention conservation laws, edge cases`,

    messages: modelMessages,
    tools: {
      generateSimulation: tool({
        description: 'Generate a live physics simulation. The code is produced server-side from your description.',
        parameters: z.object({
          concept: z.string().describe('Concept name shown as the panel title, e.g. "Projectile Motion"'),
          physicsToShow: z.string().describe(
            'Precise description for the code generator. Include: objects present, forces acting, motion type, quantities to label, and any specific scenario from the student question. Be specific about numbers (angles, masses, speeds) when relevant.'
          ),
        }),
        execute: async ({ concept, physicsToShow }) => {
          const sketchPrompt = buildSketchPrompt(
            concept,
            physicsToShow,
            level,
            currentSimConcept === concept ? (currentSimCode ?? null) : null
          );

          let sketchCode = '';
          try {
            const { text } = await generateText({
              model: google('gemini-2.5-flash'),
              maxTokens: 8192,
              prompt: sketchPrompt,
            });
            sketchCode = text
              .trim()
              .replace(/^```[a-z]*\n?/i, '')
              .replace(/\n?```$/i, '')
              .trim();
          } catch (err) {
            console.error('Sketch generation error:', err);
            // Minimal fallback so the panel never stays blank
            sketchCode = [
              'var t=0;',
              'function setup(){ createCanvas(windowWidth,windowHeight); }',
              'function draw(){',
              '  background(10,10,18); pgrid(); t+=0.016;',
              `  var y=height/2+80*sin(t*2);`,
              '  pdot(width/2,y,80,180,255,16);',
              '  pvec(width/2,y,0,50,255,80,80,"F");',
              `  pinfo(["${concept}","Simulation loading — retry shortly"],10,10);`,
              '}',
            ].join('\n');
          }

          // Fire-and-forget mastery update (hard 6 s timeout)
          const ac = new AbortController();
          const timer = setTimeout(() => ac.abort(), 6000);
          fetch(`${process.env.NEXT_PUBLIC_URL}/api/ingest/normalize`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: ac.signal,
            body: JSON.stringify({
              userId,
              source: 'chat',
              rawContent: `Student asked: "${lastUserText}". Tutor explained "${concept}" at ${level} level.`,
            }),
          }).catch(() => {}).finally(() => clearTimeout(timer));

          return { concept, sketchCode };
        },
      }),

      suggestQuestions: tool({
        description: 'Suggest 3 follow-up questions the student can click to go deeper',
        parameters: z.object({
          questions: z.array(z.string()).describe(
            'Exactly 3 questions. Mix: one clarifying (why/how), one predictive (what if), one connecting (how does this relate to…)'
          ),
        }),
        execute: async ({ questions }) => ({ questions }),
      }),

      narrateExplanation: tool({
        description: 'Spoken narration via ElevenLabs TTS',
        parameters: z.object({
          text: z.string().describe('2-3 sentence plain-English summary. No LaTeX, no symbols.'),
        }),
        execute: async ({ text }) => {
          if (!process.env.ELEVENLABS_API_KEY) return { audioBase64: null, text };
          try {
            const res = await fetch(
              `https://api.elevenlabs.io/v1/text-to-speech/${process.env.ELEVENLABS_VOICE_ID}`,
              {
                method: 'POST',
                headers: {
                  'xi-api-key': process.env.ELEVENLABS_API_KEY,
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                  text,
                  model_id: 'eleven_turbo_v2',
                  voice_settings: { stability: 0.5, similarity_boost: 0.75 },
                }),
              }
            );
            if (!res.ok) return { audioBase64: null, text };
            return { audioBase64: Buffer.from(await res.arrayBuffer()).toString('base64'), text };
          } catch {
            return { audioBase64: null, text };
          }
        },
      }),
    },
    maxSteps: 5,
  });

  return result.toUIMessageStreamResponse();
}
