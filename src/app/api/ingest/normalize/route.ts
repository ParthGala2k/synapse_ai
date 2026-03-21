import { generateObject } from 'ai';
import { google } from '@ai-sdk/google';
import { z } from 'zod';
import { supabase } from '@/lib/supabase';

const MasterySchema = z.object({
  concepts: z.array(z.object({
    concept_slug: z.string().describe('kebab-case identifier e.g. projectile-motion'),
    topic: z.string().describe('Human readable e.g. Projectile Motion'),
    subtopics_understood: z.array(z.string()).describe('Specific aspects the student demonstrates understanding of'),
    understanding_score: z.number().min(0).max(100).describe(
      '0-30: mentioned/asked about, 31-60: described in own words, 61-80: applied equations, 81-100: derived or taught to others'
    ),
    misconceptions: z.array(z.string()).describe('Gaps or errors in reasoning found in the content'),
  })),
});

export async function POST(req: Request) {
  const { userId, rawContent, source } = await req.json();

  if (!userId || !rawContent || !source) {
    return Response.json({ error: 'userId, rawContent, source are required' }, { status: 400 });
  }

  const validSources = ['notebooklm', 'pdf_upload', 'whatsapp', 'chat', 'image'];
  if (!validSources.includes(source)) {
    return Response.json({ error: `source must be one of: ${validSources.join(', ')}` }, { status: 400 });
  }

  // Log raw event
  await supabase.from('raw_knowledge_events').insert({
    user_id: userId,
    source,
    raw_content: rawContent.slice(0, 10000),
    normalized: false,
  });

  // Extract structured understanding via Gemini
  const { object } = await generateObject({
    model: google('gemini-2.5-flash'),
    schema: MasterySchema,
    prompt: `You are analyzing a student's physics study content to assess their understanding.

Source type: ${source}
Content:
---
${rawContent.slice(0, 8000)}
---

Extract every physics concept present. Score strictly:
- 0-30: concept is mentioned or asked about but not engaged with
- 31-60: concept is described in the student's own words
- 61-80: equations are used or applied to problems
- 81-100: concept is derived from first principles, or explained to others

Only include physics concepts. Ignore greetings and off-topic text.
Be strict — a student asking "what is gravity?" scores 10 on gravity, not 50.`,
  });

  // Upsert each concept with weighted blend
  const results = [];
  for (const concept of object.concepts) {
    const { data: existing } = await supabase
      .from('user_concept_mastery')
      .select('*')
      .eq('user_id', userId)
      .eq('concept_slug', concept.concept_slug)
      .single();

    const newScore = existing
      ? Math.round((existing.understanding_score * 0.6) + (concept.understanding_score * 0.4))
      : concept.understanding_score;

    const { data, error } = await supabase
      .from('user_concept_mastery')
      .upsert({
        user_id: userId,
        concept_slug: concept.concept_slug,
        topic: concept.topic,
        understanding_score: newScore,
        subtopics_understood: Array.from(new Set([
          ...(existing?.subtopics_understood ?? []),
          ...concept.subtopics_understood,
        ])),
        misconceptions: concept.misconceptions,
        exposure_count: (existing?.exposure_count ?? 0) + 1,
        last_source: source,
        last_updated: new Date().toISOString(),
      }, { onConflict: 'user_id,concept_slug' })
      .select()
      .single();

    if (!error && data) results.push(data);
  }

  // Mark raw event as normalized
  await supabase
    .from('raw_knowledge_events')
    .update({ normalized: true })
    .eq('user_id', userId)
    .eq('normalized', false);

  return Response.json({
    source,
    concepts_extracted: results.length,
    concepts: results.map(r => ({
      topic: r.topic,
      score: r.understanding_score,
      misconceptions: r.misconceptions,
    })),
  });
}
