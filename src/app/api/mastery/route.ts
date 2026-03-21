import { supabase } from '@/lib/supabase';

export async function GET(req: Request) {
  const userId = new URL(req.url).searchParams.get('userId');

  if (!userId) {
    return Response.json({ error: 'userId is required' }, { status: 400 });
  }

  const { data, error } = await supabase
    .from('user_concept_mastery')
    .select('topic, concept_slug, understanding_score, subtopics_understood, misconceptions, last_source, exposure_count, last_updated')
    .eq('user_id', userId)
    .order('last_updated', { ascending: false });

  if (error) return Response.json({ error }, { status: 500 });

  return Response.json({ userId, mastery: data ?? [] });
}
