import { parseWhatsAppExport } from '@/lib/whatsapp-parser';

export async function POST(req: Request) {
  const formData = await req.formData();
  const file = formData.get('file') as File | null;
  const userId = formData.get('userId') as string | null;
  const userName = formData.get('userName') as string | null; // user's WhatsApp display name

  if (!file || !userId) {
    return Response.json({ error: 'file and userId are required' }, { status: 400 });
  }

  if (!file.name.endsWith('.txt')) {
    return Response.json({ error: 'Upload a WhatsApp chat export .txt file' }, { status: 400 });
  }

  const raw = await file.text();
  const parsed = parseWhatsAppExport(raw, userName ?? undefined);

  if (!parsed.trim()) {
    return Response.json({ error: 'No messages found in export' }, { status: 400 });
  }

  const res = await fetch(`${process.env.NEXT_PUBLIC_URL}/api/ingest/normalize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId, rawContent: parsed, source: 'whatsapp' }),
  });

  const data = await res.json();
  return Response.json(data, { status: res.status });
}
