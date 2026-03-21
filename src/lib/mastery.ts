import { supabase } from './supabase';

export async function getUserMastery(userId: string) {
  const { data } = await supabase
    .from('user_concept_mastery')
    .select('topic, understanding_score, subtopics_understood, misconceptions')
    .eq('user_id', userId)
    .order('understanding_score', { ascending: false });

  return data ?? [];
}

export function buildMasteryPrompt(mastery: Awaited<ReturnType<typeof getUserMastery>>): string {
  if (!mastery.length) {
    return 'No prior knowledge recorded — treat this student as a complete beginner.';
  }

  const lines = mastery.map(m => {
    const subs = m.subtopics_understood?.length ? `knows [${m.subtopics_understood.join(', ')}]` : '';
    const misc = m.misconceptions?.length ? `misconceptions: [${m.misconceptions.join(', ')}]` : '';
    return `- ${m.topic}: score=${m.understanding_score}/100 ${subs} ${misc}`.trim();
  });

  return lines.join('\n');
}

export function getOverallLevel(mastery: Awaited<ReturnType<typeof getUserMastery>>): string {
  if (!mastery.length) return 'beginner';
  const avg = mastery.reduce((sum, m) => sum + m.understanding_score, 0) / mastery.length;
  if (avg < 35) return 'beginner';
  if (avg < 65) return 'intermediate';
  return 'advanced';
}
