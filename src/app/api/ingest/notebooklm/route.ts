export async function POST(req: Request) {
  const { userId, transcript } = await req.json();

  if (!userId || !transcript) {
    return Response.json({ error: 'userId and transcript are required' }, { status: 400 });
  }

  const res = await fetch(`${process.env.NEXT_PUBLIC_URL}/api/ingest/normalize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId, rawContent: transcript, source: 'notebooklm' }),
  });

  const data = await res.json();
  return Response.json(data, { status: res.status });
}
