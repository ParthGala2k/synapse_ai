/**
 * Parses a WhatsApp chat export (.txt) into plain text.
 * WhatsApp export format:
 *   [DD/MM/YY, HH:MM:SS] Author: Message
 *   or
 *   MM/DD/YY, HH:MM - Author: Message
 */
export function parseWhatsAppExport(raw: string, targetUserName?: string): string {
  const lines = raw.split('\n');

  // Match both WhatsApp export formats
  const pattern = /^[\[﻿]?(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4})[,\s]+\d{1,2}:\d{2}(?::\d{2})?(?:\s?[AP]M)?[\]﻿]?\s[-–]\s(.+?):\s(.+)$/;

  const messages: { author: string; text: string }[] = [];

  for (const line of lines) {
    const match = line.trim().match(pattern);
    if (match) {
      messages.push({ author: match[2].trim(), text: match[3].trim() });
    }
  }

  if (messages.length === 0) return raw; // fallback: return raw if format unrecognised

  // If a target user is specified, surface their messages prominently
  if (targetUserName) {
    const mine = messages.filter(m =>
      m.author.toLowerCase().includes(targetUserName.toLowerCase())
    );
    const others = messages.filter(m =>
      !m.author.toLowerCase().includes(targetUserName.toLowerCase())
    );

    return [
      `STUDENT MESSAGES (${targetUserName}):\n${mine.map(m => m.text).join('\n')}`,
      `\nGROUP CONTEXT:\n${others.map(m => `${m.author}: ${m.text}`).join('\n')}`,
    ].join('\n\n');
  }

  return messages.map(m => `${m.author}: ${m.text}`).join('\n');
}
