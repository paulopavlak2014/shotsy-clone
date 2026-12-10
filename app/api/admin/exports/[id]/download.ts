import { NextApiRequest, NextApiResponse } from 'next';

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Não autorizado' });
  }

  const { id } = req.query;

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Método não permitido' });
  }

  // In real app, serve the actual file
  // For now, return mock data
  const mockData = {
    exportedAt: new Date().toISOString(),
    exportId: id,
    data: {
      users: [],
      injections: [],
      sideEffects: [],
      weightEntries: [],
      medications: [],
    },
  };

  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="shotsy-export-${id}.json"`);
  res.status(200).send(JSON.stringify(mockData, null, 2));
}