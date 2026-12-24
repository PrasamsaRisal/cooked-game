import type { VercelRequest, VercelResponse } from '@vercel/node';
import { handleAutopsy } from './_lib/core.js';

export const config = { maxDuration: 10 };

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'method_not_allowed' });
    return;
  }
  try {
    const out = await handleAutopsy(req.body, process.env);
    res.status(out.status).json(out.body);
  } catch {
    res.status(500).json({ error: 'server_error' });
  }
}
