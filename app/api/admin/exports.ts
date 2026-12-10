import { NextApiRequest, NextApiResponse } from 'next';

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Não autorizado' });
  }

  if (req.method === 'GET') {
    // List exports
    const exports = [
      {
        id: '1',
        type: 'full',
        format: 'json',
        status: 'completed',
        created_at: Date.now() - 86400000,
        completed_at: Date.now() - 86350000,
        file_size: 2450000,
        download_url: '/api/admin/exports/1/download',
      },
      {
        id: '2',
        type: 'users',
        format: 'csv',
        status: 'completed',
        created_at: Date.now() - 172800000,
        completed_at: Date.now() - 172750000,
        file_size: 125000,
        download_url: '/api/admin/exports/2/download',
      },
    ];
    return res.status(200).json({ exports });
  }

  if (req.method === 'POST') {
    // Create export
    const { type, format } = req.body;
    
    if (!type || !format) {
      return res.status(400).json({ error: 'type e format são obrigatórios' });
    }

    const exportJob = {
      id: String(Date.now()),
      type,
      format,
      status: 'processing',
      created_at: Date.now(),
    };

    // In real app, start background job
    setTimeout(() => {
      exportJob.status = 'completed';
      exportJob.completed_at = Date.now();
      exportJob.file_size = Math.floor(Math.random() * 5000000) + 100000;
      exportJob.download_url = `/api/admin/exports/${exportJob.id}/download`;
    }, 2000);

    return res.status(201).json(exportJob);
  }

  return res.status(405).json({ error: 'Método não permitido' });
}