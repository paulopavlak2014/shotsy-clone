import { and, eq, notInArray, sql } from 'drizzle-orm';
import * as schema from './schema';

type DbLike = {
  select: (...args: any[]) => any;
  insert: (...args: any[]) => any;
  update: (...args: any[]) => any;
  /** expo-sqlite (execSync exposto como exec pelo drizzle/sql.js) */
  exec?: (sql: string) => unknown;
  run?: (sql: string) => unknown;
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
  defaultDose: number;
  doseUnit: 'mg' | 'mcg';
  maxDose: number;
  titrationSchedule: TitrationStep[];
  injectionSites: string[];
  color: string;
  icon: string;
  description: string;
  labelSource: string;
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
    id: 'rybelsus',
    name: 'Rybelsus',
    brandName: 'Rybelsus',
    activeIngredient: 'Semaglutida (oral)',
    concentration: 'Comprimidos de 3 mg, 7 mg e 14 mg',
    form: 'oral',
    frequency: 'daily',
    defaultDose: 3,
    doseUnit: 'mg',
    maxDose: 14,
    titrationSchedule: [
      { day: 1, dose: 3 },
      { day: 31, dose: 7 },
      { day: 61, dose: 14 },
    ],
    injectionSites: [],
    color: '#0d9488',
    icon: '💊',
    description:
      '1 comprimido ao dia, em jejum, somente com água (até ~120 mL). Engolir inteiro e esperar 30 minutos antes de comer, beber ou tomar outro medicamento oral. 3 mg é só início.',
    labelSource: 'Bula FDA — Rybelsus (semaglutida oral), revisão 01/2026, §2.1, §2.2 e §3',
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
    id: 'victoza',
    name: 'Victoza',
    brandName: 'Victoza',
    activeIngredient: 'Liraglutida',
    concentration: '18 mg/3 mL (6 mg/mL) — doses de 0,6, 1,2 e 1,8 mg',
    form: 'injection',
    frequency: 'daily',
    defaultDose: 0.6,
    doseUnit: 'mg',
    maxDose: 1.8,
    titrationSchedule: [
      { week: 1, dose: 0.6 },
      { week: 2, dose: 1.2 },
      { week: 3, dose: 1.8 },
    ],
    injectionSites: ['abdomen_left', 'abdomen_right', 'thigh_left', 'thigh_right', 'arm_left', 'arm_right'],
    color: '#7c3aed',
    icon: '💉',
    description:
      '1× por dia, independente das refeições. 0,6 mg por 1 semana (adaptação), depois 1,2 mg; se precisar, 1,8 mg após ≥1 semana. Máximo: 1,8 mg/dia.',
    labelSource: 'Bula FDA — Victoza (liraglutida), revisão 10/2025, §2.1 e §3',
  },
  {
    id: 'byetta',
    name: 'Byetta',
    brandName: 'Byetta',
    activeIngredient: 'Exenatida',
    concentration: '250 mcg/mL — caneta de 5 ou 10 mcg por dose (60 doses)',
    form: 'injection',
    // Duas aplicações por dia: o planejador automático não gera agenda para este.
    frequency: 'twice-daily',
    defaultDose: 5,
    doseUnit: 'mcg',
    maxDose: 10,
    titrationSchedule: [
      { day: 1, dose: 5 },
      { day: 31, dose: 10 },
    ],
    injectionSites: ['abdomen_left', 'abdomen_right', 'thigh_left', 'thigh_right', 'arm_left', 'arm_right'],
    color: '#ea580c',
    icon: '💉',
    description:
      '5 mcg 2× por dia, até 60 minutos antes do café e do jantar (refeições ~6 h apartadas). Após 1 mês pode subir para 10 mcg 2× por dia. Nunca aplicar depois de comer.',
    labelSource: 'Bula FDA — Byetta (exenatida), revisão 09/2025, §2.1 e §3',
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

  // Entradas de versões antigas que não estão mais no catálogo (ex.: itens
  // manipulados criados por outra versão do app) passam a ser tratadas como
  // personalizadas — assim a UI não as apresenta como "Padrão".
  try {
    db.update(schema.medications)
      .set({ isCustom: true })
      .where(
        and(
          eq(schema.medications.isCustom, false),
          notInArray(
            schema.medications.id,
            DEFAULT_MEDICATIONS.map((m) => m.id)
          )
        )
      )
      .run();
  } catch (error) {
    console.warn('Não foi possível migrar medicamentos legados:', error);
  }
}
