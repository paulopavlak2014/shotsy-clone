import { NextApiRequest, NextApiResponse } from 'next';

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Método não permitido' });
  }

  // Verify admin auth (in real app, check JWT token)
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Não autorizado' });
  }

  // Mock stats - in real app, query from database
  const stats = {
    users: {
      total: 0,
      new_today: 0,
      new_this_week: 0,
      new_this_month: 0,
      active_24h: 0,
      active_7d: 0,
      active_30d: 0,
    },
    engagement: {
      dau: 0,
      mau: 0,
      retention_d1: 0,
      retention_d7: 0,
      retention_d30: 0,
      sessions_per_user: 0,
    },
    injections: {
      total: 0,
      avg_per_user: 0,
      adherence_rate: 0,
      by_medication: {},
    },
    revenue: {
      mrr: 0,
      arr: 0,
      churn_rate: 0,
      ltv: 0,
    },
    system: {
      uptime: process.uptime(),
      memory: process.memoryUsage(),
      db_size: 0,
    },
  };

  res.status(200).json(stats);
}