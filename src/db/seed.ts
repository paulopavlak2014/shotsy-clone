import { and, eq, notInArray, sql } from 'drizzle-orm';
import * as schema from './schema';

type DbLike = {
  select: (...args: any[]) => any;
  insert: (...args: any[]) => any;
  update: (...args: any[]) => any;
  delete: (...args: any[]) => any;
};

/**
 * Etapa de titulação. `week` para ajustes semanais, `day` para ajustes a cada
 * 30 dias (comprimidos). `dose` é sempre a dose POR APLICAÇÃO/COMPRIMIDO.
 */
interface TitrationStep {
  week?: number;
  day?: number;
  dose: number;
}

interface CatalogEntry {
  id: string;
  name: string;
  brandName: string;
  activeIngredient: string;
  concentration: string;
  form: 'injection' | 'oral';
  /** weekly | daily | twice-daily */
  frequency: string;
  /** null quando não existe dose publicada (produto sem registro). */
  defaultDose: number | null;
  doseUnit: 'mg' | 'mcg';
  maxDose: number | null;
  titrationSchedule: TitrationStep[];
  injectionSites: string[];
  color: string;
  icon: string;
  description: string;
  labelSource: string;
  /** Produto proibido/sem registro na Anvisa: sem dose sugerida. */
  isUnregulated?: boolean;
}

/**
 * Catálogo padrão — 10 das terapias GLP-1 mais utilizadas.
 *
 * Doses, unidades, limites máximos, esquemas de titulação e apresentações foram
 * transcritos das bulas americanas (FDA, seções "Dosage and Administration" e
 * "Dosage Forms and Strengths"). Cada item guarda a revisão da bula usada em
 * `labelSource`. Nada aqui é estimado ou inventado.
 *
 * ⚠️ Isto é material de referência para o usuário anotar o que o médico
 * prescreveu — não substitui a receita nem a bula do seu país.
 */
export const DEFAULT_MEDICATIONS: CatalogEntry[] = [
  {
    id: 'ozempic',
    name: 'Ozempic',
    brandName: 'Ozempic',
    activeIngredient: 'Semaglutida',
    concentration: '0,68 / 1,34 / 2,68 mg/mL — canetas de 2, 4 e 8 mg/3 mL',
    form: 'injection',
    frequency: 'weekly',
    defaultDose: 0.25,
    doseUnit: 'mg',
    maxDose: 2,
    // 0,25 mg por 4 semanas -> 0,5 mg -> 1 mg -> 2 mg (máximo)
    titrationSchedule: [
      { week: 1, dose: 0.25 },
      { week: 5, dose: 0.5 },
      { week: 9, dose: 1 },
      { week: 13, dose: 2 },
    ],
    injectionSites: ['abdomen_left', 'abdomen_right', 'thigh_left', 'thigh_right', 'arm_left', 'arm_right'],
    color: '#16a34a',
    icon: '💉',
    description:
      '1× por semana. 0,25 mg é só adaptação (4 semanas); depois 0,5 mg. Manutenção e máximo: 0,5, 1 ou 2 mg por semana. Não existe dose de 1,7 mg em Ozempic.',
    labelSource: 'Bula FDA — Ozempic (semaglutida), revisão 05/2026, §2.2 e §3',
  },
  {
    id: 'wegovy',
    name: 'Wegovy',
    brandName: 'Wegovy',
    activeIngredient: 'Semaglutida',
    concentration: 'Canetas dose única: 0,25 e 0,5 mg/0,5 mL; 1 mg/0,5 mL; 1,7 e 2,4 mg/0,75 mL',
    form: 'injection',
    frequency: 'weekly',
    defaultDose: 0.25,
    doseUnit: 'mg',
    maxDose: 2.4,
    titrationSchedule: [
      { week: 1, dose: 0.25 },
      { week: 5, dose: 0.5 },
      { week: 9, dose: 1 },
      { week: 13, dose: 1.7 },
      { week: 17, dose: 2.4 },
    ],
    injectionSites: ['abdomen_left', 'abdomen_right', 'thigh_left', 'thigh_right', 'arm_left', 'arm_right'],
    color: '#3b82f6',
    icon: '💉',
    description:
      '1× por semana: 0,25 → 0,5 → 1 → 1,7 mg (4 semanas cada) e manutenção de 1,7 ou 2,4 mg. Existe também Wegovy HD 7,2 mg/semana para quem já tolera 2,4 mg há ≥4 semanas.',
    labelSource: 'Bula FDA — Wegovy (semaglutida), revisão 06/2026, §2.2 Tabela 1 e §3',
  },
  {
    id: 'mounjaro',
    name: 'Mounjaro',
    brandName: 'Mounjaro',
    activeIngredient: 'Tirzepatida',
    concentration: '2,5 / 5 / 7,5 / 10 / 12,5 / 15 mg por 0,5 mL (caneta dose única)',
    form: 'injection',
    frequency: 'weekly',
    defaultDose: 2.5,
    doseUnit: 'mg',
    maxDose: 15,
    titrationSchedule: [
      { week: 1, dose: 2.5 },
      { week: 5, dose: 5 },
      { week: 9, dose: 7.5 },
      { week: 13, dose: 10 },
      { week: 17, dose: 12.5 },
      { week: 21, dose: 15 },
    ],
    injectionSites: ['abdomen_left', 'abdomen_right', 'thigh_left', 'thigh_right', 'arm_left', 'arm_right'],
    color: '#f97316',
    icon: '💉',
    description:
      '1× por semana. 2,5 mg é só início (não é dose de controle). Sobe em passos de 2,5 mg após ≥4 semanas na dose atual. Máximo em adultos: 15 mg/semana.',
    labelSource: 'Bula FDA — Mounjaro (tirzepatida), revisão 04/2026, §2.1 e §3',
  },
  {
    id: 'zepbound',
    name: 'Zepbound',
    brandName: 'Zepbound',
    activeIngredient: 'Tirzepatida',
    concentration: '2,5 / 5 / 7,5 / 10 / 12,5 / 15 mg por 0,5 mL (caneta ou frasco-aposente KwikPen)',
    form: 'injection',
    frequency: 'weekly',
    defaultDose: 2.5,
    doseUnit: 'mg',
    maxDose: 15,
    titrationSchedule: [
      { week: 1, dose: 2.5 },
      { week: 5, dose: 5 },
      { week: 9, dose: 7.5 },
      { week: 13, dose: 10 },
      { week: 17, dose: 12.5 },
      { week: 21, dose: 15 },
    ],
    injectionSites: ['abdomen_left', 'abdomen_right', 'thigh_left', 'thigh_right', 'arm_left', 'arm_right'],
    color: '#8b5cf6',
    icon: '💉',
    description:
      '1× por semana, 2,5 mg por 4 semanas e depois passos de 2,5 mg a cada ≥4 semanas. Manutenção usual: 5, 10 ou 15 mg. Máximo: 15 mg/semana.',
    labelSource: 'Bula FDA — Zepbound (tirzepatida), revisão 08/2026, §2.1, §2.2 e §3',
  },
  {
    id: 'wegovy-tab',
    name: 'Wegovy comprimidos',
    brandName: 'Wegovy',
    activeIngredient: 'Semaglutida (oral)',
    concentration: 'Comprimidos de 1,5 mg, 4 mg, 9 mg e 25 mg',
    form: 'oral',
    frequency: 'daily',
    defaultDose: 1.5,
    doseUnit: 'mg',
    maxDose: 25,
    titrationSchedule: [
      { day: 1, dose: 1.5 },
      { day: 31, dose: 4 },
      { day: 61, dose: 9 },
      { day: 91, dose: 25 },
    ],
    injectionSites: [],
    color: '#db2777',
    icon: '💊',
    description:
      'Iniciar com 1,5 mg ao dia por 30 dias e subir a cada 30 dias (4 mg → 9 mg → 25 mg). Manutenção recomendada: 25 mg ao dia. Não é intercambiável com Rybelsus mg por mg.',
    labelSource: 'Bula FDA — Wegovy comprimidos, revisão 06/2026, §2.2 e §3',
  },
  {
    id: 'trulicity',
    name: 'Trulicity',
    brandName: 'Trulicity',
    activeIngredient: 'Dulaglutida',
    concentration: '0,75 / 1,5 / 3 / 4,5 mg por 0,5 mL (caneta dose única)',
    form: 'injection',
    frequency: 'weekly',
    defaultDose: 0.75,
    doseUnit: 'mg',
    maxDose: 4.5,
    titrationSchedule: [
      { week: 1, dose: 0.75 },
      { week: 5, dose: 1.5 },
      { week: 9, dose: 3 },
      { week: 13, dose: 4.5 },
    ],
    injectionSites: ['abdomen_left', 'abdomen_right', 'thigh_left', 'thigh_right', 'arm_left', 'arm_right'],
    color: '#65a30d',
    icon: '💉',
    description:
      '1× por semana. Início 0,75 mg; após 4 semanas pode ir a 1,5 mg; aumentos seguintes em passos de 1,5 mg a cada ≥4 semanas. Máximo: 4,5 mg/semana.',
    labelSource: 'Bula FDA — Trulicity (dulaglutida), revisão 03/2026, §2.1 e §3',
  },
  {
    id: 'saxenda',
    name: 'Saxenda',
    brandName: 'Saxenda',
    activeIngredient: 'Liraglutida',
    concentration: '6 mg/mL — caneta de 3 mL, doses de 0,6 a 3 mg',
    form: 'injection',
    frequency: 'daily',
    defaultDose: 0.6,
    doseUnit: 'mg',
    maxDose: 3,
    // Saxenda titula 1 mg por semana até 3 mg
    titrationSchedule: [
      { week: 1, dose: 0.6 },
      { week: 2, dose: 1.2 },
      { week: 3, dose: 1.8 },
      { week: 4, dose: 2.4 },
      { week: 5, dose: 3 },
    ],
    injectionSites: ['abdomen_left', 'abdomen_right', 'thigh_left', 'thigh_right', 'arm_left', 'arm_right'],
    color: '#0891b2',
    icon: '💉',
    description:
      '1× por dia, em qualquer horário, independente das refeições. Subir 0,6 mg por semana até 3 mg. Doses menores são só de adaptação; se não tolerar 3 mg, a bula orienta descontinuar.',
    labelSource: 'Bula FDA — Saxenda (liraglutida), revisão 02/2026, §2.2 Tabela 1 e §3',
  },
  {
    id: 'lipoless',
    name: 'Lipoless',
    brandName: 'Lipoless',
    activeIngredient: 'Tirzepatida',
    concentration: 'Caneta — 10, 12,5 e 15 mg (Lipoless MD 15 mg)',
    form: 'injection',
    frequency: 'weekly',
    defaultDose: 2.5,
    doseUnit: 'mg',
    maxDose: 15,
    titrationSchedule: [
      { week: 1, dose: 2.5 },
      { week: 5, dose: 5 },
      { week: 9, dose: 7.5 },
      { week: 13, dose: 10 },
      { week: 17, dose: 12.5 },
      { week: 21, dose: 15 },
    ],
    injectionSites: ['abdomen_left', 'abdomen_right', 'thigh_left', 'thigh_right', 'arm_left', 'arm_right'],
    color: '#0ea5e9',
    icon: '💉',
    description:
      'Laboratório Éticos. 1× por semana. Mesma titulação da tirzepatida: 2,5 mg por 4 semanas, depois 5, 7,5, 10, 12,5 e 15 mg a cada ≥4 semanas.',
    labelSource: 'Sem bula própria no Brasil — dose de referência da tirzepatida (bula Zepbound/Mounjaro)',
  },
  {
    id: 'tg',
    name: 'T.G.',
    brandName: 'T.G.',
    activeIngredient: 'Tirzepatida',
    concentration: 'Frasco-ampola — 10 e 15 mg (T.G. 5 = 5 mg)',
    form: 'injection',
    frequency: 'weekly',
    defaultDose: 2.5,
    doseUnit: 'mg',
    maxDose: 15,
    titrationSchedule: [
      { week: 1, dose: 2.5 },
      { week: 5, dose: 5 },
      { week: 9, dose: 7.5 },
      { week: 13, dose: 10 },
      { week: 17, dose: 12.5 },
      { week: 21, dose: 15 },
    ],
    injectionSites: ['abdomen_left', 'abdomen_right', 'thigh_left', 'thigh_right', 'arm_left', 'arm_right'],
    color: '#14b8a6',
    icon: '💉',
    description:
      'Laboratórios Indufar / Landerlan. Frasco para aplicação com seringa. Titulação da tirzepatida: 2,5 → 5 → 7,5 → 10 → 12,5 → 15 mg, a cada ≥4 semanas.',
    labelSource: 'Sem bula própria no Brasil — dose de referência da tirzepatida (bula Zepbound/Mounjaro)',
  },
  {
    id: 'tirzec',
    name: 'Tirzec',
    brandName: 'Tirzec',
    activeIngredient: 'Tirzepatida',
    concentration: 'Frasco líquido e caneta (Tirzec Pen) — 15 mg',
    form: 'injection',
    frequency: 'weekly',
    defaultDose: 2.5,
    doseUnit: 'mg',
    maxDose: 15,
    titrationSchedule: [
      { week: 1, dose: 2.5 },
      { week: 5, dose: 5 },
      { week: 9, dose: 7.5 },
      { week: 13, dose: 10 },
      { week: 17, dose: 12.5 },
      { week: 21, dose: 15 },
    ],
    injectionSites: ['abdomen_left', 'abdomen_right', 'thigh_left', 'thigh_right', 'arm_left', 'arm_right'],
    color: '#8b5cf6',
    icon: '💉',
    description:
      'Laboratório Quimfa. 1× por semana, com a titulação da tirzepatida (2,5 → 5 → 7,5 → 10 → 12,5 → 15 mg).',
    labelSource: 'Sem bula própria no Brasil — dose de referência da tirzepatida (bula Zepbound/Mounjaro)',
  },
  {
    id: 'gluconex',
    name: 'Gluconex',
    brandName: 'Gluconex',
    activeIngredient: 'Tirzepatida',
    concentration: 'Caixa com frascos-ampola ou seringas dosadas',
    form: 'injection',
    frequency: 'weekly',
    defaultDose: 2.5,
    doseUnit: 'mg',
    maxDose: 15,
    titrationSchedule: [
      { week: 1, dose: 2.5 },
      { week: 5, dose: 5 },
      { week: 9, dose: 7.5 },
      { week: 13, dose: 10 },
      { week: 17, dose: 12.5 },
      { week: 21, dose: 15 },
    ],
    injectionSites: ['abdomen_left', 'abdomen_right', 'thigh_left', 'thigh_right', 'arm_left', 'arm_right'],
    color: '#f59e0b',
    icon: '💉',
    description:
      'Laboratório Lasca (grupo Vicente Scavone). Em frasco/seringa, a dose é medida na hora — confira sempre com quem prescreveu. Titulação da tirzepatida até 15 mg.',
    labelSource: 'Sem bula própria no Brasil — dose de referência da tirzepatida (bula Zepbound/Mounjaro)',
  },
  {
    id: 'tirzedral',
    name: 'Tirzedral',
    brandName: 'Tirzedral',
    activeIngredient: 'Tirzepatida',
    concentration: 'Caneta / frasco — 15 mg',
    form: 'injection',
    frequency: 'weekly',
    defaultDose: 2.5,
    doseUnit: 'mg',
    maxDose: 15,
    titrationSchedule: [
      { week: 1, dose: 2.5 },
      { week: 5, dose: 5 },
      { week: 9, dose: 7.5 },
      { week: 13, dose: 10 },
      { week: 17, dose: 12.5 },
      { week: 21, dose: 15 },
    ],
    injectionSites: ['abdomen_left', 'abdomen_right', 'thigh_left', 'thigh_right', 'arm_left', 'arm_right'],
    color: '#ef4444',
    icon: '💉',
    description:
      'Laboratórios Catedral. 1× por semana, seguindo a titulação da tirzepatida (2,5 mg de início, até 15 mg).',
    labelSource: 'Sem bula própria no Brasil — dose de referência da tirzepatida (bula Zepbound/Mounjaro)',
  },
];

export function seedDefaultMedications(db: DbLike) {
  for (const med of DEFAULT_MEDICATIONS) {
    const values = {
      id: med.id,
      name: med.name,
      brandName: med.brandName,
      activeIngredient: med.activeIngredient,
      concentration: med.concentration,
      form: med.form,
      frequency: med.frequency,
      defaultDose: med.defaultDose,
      doseUnit: med.doseUnit,
      maxDose: med.maxDose,
      titrationSchedule: JSON.stringify(med.titrationSchedule),
      injectionSites: JSON.stringify(med.injectionSites),
      color: med.color,
      icon: med.icon,
      description: med.description,
      labelSource: med.labelSource,
      isUnregulated: !!med.isUnregulated,
      isCustom: false,
      updatedAt: Date.now(),
    };

    try {
      const existing = db.select().from(schema.medications).where(sql`id = ${med.id}`).get();
      if (!existing) {
        db.insert(schema.medications).values({ ...values, createdAt: Date.now() }).run();
      } else if (!existing.isCustom) {
        // Corrigir o catálogo padrão é seguro: nunca sobrescreve medicamento
        // criado pelo usuário. Assim doses erradas de versões antigas são
        // revistas quando o app é atualizado.
        db.update(schema.medications).set(values).where(sql`id = ${med.id}`).run();
      }
    } catch (error) {
      console.error('Falha ao carregar o medicamento', med.id, error);
    }
  }

  // Medicamentos que saíram do catálogo (ex.: Rybelsus, Victoza, Byetta em
  // versões antigas): se ninguém usa, apaga; se um tratamento depende dele,
  // mantém como personalizado para não quebrar o histórico do usuário.
  try {
    const catalogIds = DEFAULT_MEDICATIONS.map((m) => m.id);
    const orfaos = db
      .select({ id: schema.medications.id })
      .from(schema.medications)
      .where(
        and(
          eq(schema.medications.isCustom, false),
          notInArray(schema.medications.id, catalogIds)
        )
      )
      .all();

    for (const { id } of orfaos) {
      const emUso = db
        .select({ id: schema.userMedications.id })
        .from(schema.userMedications)
        .where(eq(schema.userMedications.medicationId, id))
        .get();

      if (emUso) {
        db.update(schema.medications).set({ isCustom: true }).where(eq(schema.medications.id, id)).run();
      } else {
        db.delete(schema.medications).where(eq(schema.medications.id, id)).run();
      }
    }
  } catch (error) {
    console.warn('Não foi possível limpar medicamentos fora do catálogo:', error);
  }
}
