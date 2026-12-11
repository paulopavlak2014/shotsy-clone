import { sql } from 'drizzle-orm';
import * as schema from './schema';

type DbLike = {
  select: (...args: any[]) => any;
  insert: (...args: any[]) => any;
};

export function seedDefaultMedications(db: DbLike) {
  const defaultMeds = [
    {
      id: 'ozempic',
      name: 'Ozempic',
      brandName: 'Ozempic',
      activeIngredient: 'Semaglutida',
      concentration: '1mg/0.74mL',
      form: 'injection',
      frequency: 'weekly',
      defaultDose: 0.5,
      doseUnit: 'mg',
      maxDose: 2.0,
      titrationSchedule: JSON.stringify([
        { week: 1, dose: 0.25 },
        { week: 5, dose: 0.5 },
        { week: 9, dose: 1.0 },
        { week: 13, dose: 1.7 },
        { week: 17, dose: 2.0 },
      ]),
      injectionSites: JSON.stringify(['abdomen_left', 'abdomen_right', 'thigh_left', 'thigh_right']),
      color: '#16a34a',
      icon: '💉',
      isCustom: 0,
    },
    {
      id: 'wegovy',
      name: 'Wegovy',
      brandName: 'Wegovy',
      activeIngredient: 'Semaglutida',
      concentration: '2.4mg/0.75mL',
      form: 'injection',
      frequency: 'weekly',
      defaultDose: 0.25,
      doseUnit: 'mg',
      maxDose: 2.4,
      titrationSchedule: JSON.stringify([
        { week: 1, dose: 0.25 },
        { week: 5, dose: 0.5 },
        { week: 9, dose: 1.0 },
        { week: 13, dose: 1.7 },
        { week: 17, dose: 2.4 },
      ]),
      injectionSites: JSON.stringify(['abdomen_left', 'abdomen_right', 'thigh_left', 'thigh_right']),
      color: '#3b82f6',
      icon: '💉',
      isCustom: 0,
    },
    {
      id: 'mounjaro',
      name: 'Mounjaro',
      brandName: 'Mounjaro',
      activeIngredient: 'Tirzepatida',
      concentration: '2.5mg/0.5mL',
      form: 'injection',
      frequency: 'weekly',
      defaultDose: 2.5,
      doseUnit: 'mg',
      maxDose: 15.0,
      titrationSchedule: JSON.stringify([
        { week: 1, dose: 2.5 },
        { week: 5, dose: 5.0 },
        { week: 9, dose: 7.5 },
        { week: 13, dose: 10.0 },
        { week: 17, dose: 12.5 },
        { week: 21, dose: 15.0 },
      ]),
      injectionSites: JSON.stringify(['abdomen_left', 'abdomen_right', 'thigh_left', 'thigh_right']),
      color: '#f97316',
      icon: '💉',
      isCustom: 0,
    },
    {
      id: 'zepbound',
      name: 'Zepbound',
      brandName: 'Zepbound',
      activeIngredient: 'Tirzepatida',
      concentration: '2.5mg/0.5mL',
      form: 'injection',
      frequency: 'weekly',
      defaultDose: 2.5,
      doseUnit: 'mg',
      maxDose: 15.0,
      titrationSchedule: JSON.stringify([
        { week: 1, dose: 2.5 },
        { week: 5, dose: 5.0 },
        { week: 9, dose: 7.5 },
        { week: 13, dose: 10.0 },
        { week: 17, dose: 12.5 },
        { week: 21, dose: 15.0 },
      ]),
      injectionSites: JSON.stringify(['abdomen_left', 'abdomen_right', 'thigh_left', 'thigh_right']),
      color: '#8b5cf6',
      icon: '💉',
      isCustom: 0,
    },
  ];

  for (const med of defaultMeds) {
    try {
      const exists = db.select().from(schema.medications).where(sql`id = ${med.id}`).get();
      if (!exists) {
        db.insert(schema.medications).values(med).run();
      }
    } catch (e) {
      console.error('Seed failed for', med.id, e);
    }
  }
}
