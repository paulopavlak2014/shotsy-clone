import { NextApiRequest, NextApiResponse } from 'next';

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Método não permitido' });
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Não autorizado' });
  }

  const period = req.query.period as string || '30d';

  // Mock analytics data
  const analytics = {
    overview: generateOverviewData(period),
    retention: generateRetentionData(),
    funnel: generateFunnelData(),
    medications: generateMedicationData(),
    sideEffects: generateSideEffectData(),
  };

  res.status(200).json(analytics);
}

function generateOverviewData(period: string) {
  const days = period === '7d' ? 7 : period === '90d' ? 90 : 30;
  return Array.from({ length: days }, (_, i) => ({
    date: new Date(Date.now() - (days - 1 - i) * 86400000).toISOString().split('T')[0],
    users: Math.floor(Math.random() * 50) + 100,
    injections: Math.floor(Math.random() * 200) + 50,
    side_effects: Math.floor(Math.random() * 20),
    new_users: Math.floor(Math.random() * 10),
  }));
}

function generateRetentionData() {
  return [
    { day: 1, rate: 0.72, users: 100 },
    { day: 3, rate: 0.58, users: 100 },
    { day: 7, rate: 0.45, users: 100 },
    { day: 14, rate: 0.38, users: 100 },
    { day: 30, rate: 0.28, users: 100 },
  ];
}

function generateFunnelData() {
  return [
    { step: 'Visitantes', count: 10000, conversion: 100 },
    { step: 'Cadastros', count: 3200, conversion: 32 },
    { step: 'Primeira Injeção', count: 2100, conversion: 21 },
    { step: 'Semana 1', count: 1450, conversion: 14.5 },
    { step: 'Mês 1', count: 890, conversion: 8.9 },
  ];
}

function generateMedicationData() {
  return [
    { name: 'Ozempic', count: 1250, percentage: 38 },
    { name: 'Wegovy', count: 890, percentage: 27 },
    { name: 'Mounjaro', count: 650, percentage: 20 },
    { name: 'Zepbound', count: 320, percentage: 10 },
    { name: 'Outros', count: 180, percentage: 5 },
  ];
}

function generateSideEffectData() {
  return [
    { name: 'Náusea', count: 450, severity: 'high' },
    { name: 'Dor de cabeça', count: 320, severity: 'medium' },
    { name: 'Fadiga', count: 280, severity: 'medium' },
    { name: 'Diarreia', count: 190, severity: 'high' },
    { name: 'Constipação', count: 150, severity: 'low' },
    { name: 'Tontura', count: 90, severity: 'low' },
  ];
}