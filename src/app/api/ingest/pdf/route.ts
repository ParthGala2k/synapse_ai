import { extractText } from 'unpdf';
import { GoogleGenerativeAI } from '@google/generative-ai';

export async function POST(req: Request) {
  const formData = await req.formData();
  const file = formData.get('file') as File | null;
  const userId = formData.get('userId') as string | null;

  if (!file || !userId) {
    return Response.json({ error: 'file and userId are required' }, { status: 400 });
  }

  if (!file.name.endsWith('.pdf')) {
    return Response.json({ error: 'Only PDF files accepted' }, { status: 400 });
  }

  const arrayBuffer = await file.arrayBuffer();
  // Convert to base64 before any consumption of the ArrayBuffer
  const base64 = Buffer.from(arrayBuffer).toString('base64');
  let rawContent = '';

  // Try text extraction first (works for text-based PDFs)
  try {
    const buffer = new Uint8Array(arrayBuffer.slice(0));
    const { text } = await extractText(buffer, { mergePages: true });
    rawContent = text?.trim() ?? '';
  } catch {
    // extraction failed, fall through to Gemini vision
  }

  // Fallback: send PDF directly to Gemini vision (handles scanned/image PDFs)
  if (!rawContent) {
    const genAI = new GoogleGenerativeAI(process.env.GOOGLE_GENERATIVE_AI_API_KEY!);
    const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });
    const result = await model.generateContent([
      {
        inlineData: { data: base64, mimeType: 'application/pdf' },
      },
      'Extract and transcribe all physics content from this PDF. Include all questions, equations, and explanations. Output plain text only.',
    ]);
    rawContent = result.response.text()?.trim() ?? '';
  }

  if (!rawContent) {
    return Response.json({ error: 'Could not extract content from PDF' }, { status: 400 });
  }

  const res = await fetch(`${process.env.NEXT_PUBLIC_URL}/api/ingest/normalize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId, rawContent: rawContent.slice(0, 8000), source: 'pdf_upload' }),
  });

  const data = await res.json();
  return Response.json(data, { status: res.status });
}
