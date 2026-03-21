import { createClient } from '@supabase/supabase-js';

// Server-side client with full access — only use in API routes
export const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);
