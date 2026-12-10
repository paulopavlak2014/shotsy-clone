import { NextApiRequest, NextApiResponse } from 'next';

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Método não permitido' });
  }

  // In a real app, these would come from your database
  const metrics = {
    users: {
      total: 0,
      active_24h: 0,
      active_7d: 0,
      active_30d: 0,
      new_today: 0,
      new_this_week: 0,
      new_this_month: 0,
    },
    injections: {
      total: 0,
      last_24h: 0,
      last_7d: 0,
      last_30d: 0,
      adherence_rate: 0,
      by_status: {
        pending: 0,
        administered: 0,
        skipped: 0,
        missed: 0,
      },
      by_medication: {},
    },
    side_effects: {
      total_reports: 0,
      by_severity: {
        mild: 0,
        moderate: 0,
        severe: 0,
      },
      most_common: [],
      by_medication: {},
    },
    weight: {
      total_entries: 0,
      users_tracking: 0,
      avg_weight_loss: 0,
    },
    system: {
      uptime: process.uptime(),
      memory: process.memoryUsage(),
      db_size: 0,
      api_requests_24h: 0,
      error_rate: 0,
    },
    engagement: {
      dau: 0,
      mau: 0,
      retention_d1: 0,
      retention_d7: 0,
      retention_d30: 0,
      sessions_per_user: 0,
    },
    revenue: {
      mrr: 0,
      arr: 0,
      churn_rate: 0,
      ltv: 0,
    },
  };

  res.status(200).json(metrics);
}