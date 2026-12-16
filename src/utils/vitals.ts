/**
 * Sinais vitais opcionais: pressão arterial e glicemia.
 *
 * O app não interpreta nem diagnostica: apenas formata, valida o que foi
 * digitado e converte a unidade da glicemia quando o usuário escolhe.
 */

export type GlucoseUnit = 'mg/dL' | 'mmol/L';

/** Fator de conversão entre mg/dL e mmol/L (glicose). */
export const MG_DL_PER_MMOL_L = 18.0182;

/** Lê número digitado com vírgula ou ponto. */
export function parseDecimal(input: string | null | undefined): number | null {
  if (input == null) return null;
  const normalized = String(input).trim().replace(',', '.');
  if (!normalized) return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

/** "120/80 mmHg" (ou null quando faltam valores). */
export function formatPressure(
  systolic: number | null | undefined,
  diastolic: number | null | undefined
): string | null {
  if (systolic == null || diastolic == null) return null;
  return `${Math.round(systolic)}/${Math.round(diastolic)} mmHg`;
}

/** "98 mg/dL" — usa no máximo uma casa em mmol/L. */
export function formatGlucose(value: number | null | undefined, unit: GlucoseUnit): string | null {
  if (value == null) return null;
  const rounded =
    unit === 'mmol/L' ? Math.round(value * 10) / 10 : Math.round(value);
  return `${rounded.toLocaleString('pt-BR', {
    minimumFractionDigits: unit === 'mmol/L' ? 1 : 0,
    maximumFractionDigits: unit === 'mmol/L' ? 1 : 0,
  })} ${unit}`;
}

/** Converte glicemia entre as unidades. */
export function convertGlucose(value: number, from: GlucoseUnit, to: GlucoseUnit): number {
  if (from === to) return value;
  return from === 'mg/dL' ? value / MG_DL_PER_MMOL_L : value * MG_DL_PER_MMOL_L;
}

/**
 * Valida a pressão digitada. Retorna a mensagem de erro ou null.
 * Faixas amplas apenas para pegar digitação errada (não é diagnóstico).
 */
export function validatePressure(
  systolic: number | null,
  diastolic: number | null
): string | null {
  if (systolic == null || diastolic == null) return 'Informe a pressão sistólica e a diastólica.';
  if (systolic < 40 || systolic > 300) return 'Sistólica deve ficar entre 40 e 300 mmHg.';
  if (diastolic < 20 || diastolic > 200) return 'Diastólica deve ficar entre 20 e 200 mmHg.';
  if (systolic <= diastolic) return 'A sistólica deve ser maior que a diastólica.';
  return null;
}

/**
 * Valida a glicemia na unidade informada. Retorna a mensagem de erro ou null.
 * Faixas amplas: servem para evitar erro de digitação, não para classificar.
 */
export function validateGlucose(value: number | null, unit: GlucoseUnit): string | null {
  if (value == null) return 'Informe o valor da glicemia.';
  const min = unit === 'mg/dL' ? 10 : 0.6;
  const max = unit === 'mg/dL' ? 900 : 50;
  if (value < min || value > max) {
    return `Glicemia deve ficar entre ${min} e ${max} ${unit}.`;
  }
  return null;
}

/** Rótulo curto do tipo de medição. */
export function vitalLabel(kind: 'pressure' | 'glucose'): string {
  return kind === 'pressure' ? 'Pressão' : 'Glicemia';
}

/** Faixas de refer?ncia configur?veis (valores pessoais; n?o s?o diagn?stico). */
export interface VitalRanges {
  pressureSystolicMin: number;
  pressureSystolicMax: number;
  pressureDiastolicMin: number;
  pressureDiastolicMax: number;
  /** Sempre em mg/dL (a glicemia ? convertida antes de comparar). */
  glucoseMin: number;
  glucoseMax: number;
}

export const DEFAULT_VITAL_RANGES: VitalRanges = {
  pressureSystolicMin: 100,
  pressureSystolicMax: 140,
  pressureDiastolicMin: 60,
  pressureDiastolicMax: 90,
  glucoseMin: 70,
  glucoseMax: 180,
};

export type VitalStatus = 'low' | 'ok' | 'high';

export function normalizeVitalRanges(partial?: Partial<VitalRanges> | null): VitalRanges {
  const result = { ...DEFAULT_VITAL_RANGES };
  if (!partial) return result;
  for (const key of Object.keys(result) as (keyof VitalRanges)[]) {
    const value = Number(partial[key]);
    if (Number.isFinite(value) && value > 0) result[key] = value;
  }
  return result;
}

export function pressureStatus(
  systolic: number | null | undefined,
  diastolic: number | null | undefined,
  ranges: VitalRanges = DEFAULT_VITAL_RANGES
): VitalStatus | null {
  if (systolic == null || diastolic == null || !Number.isFinite(systolic) || !Number.isFinite(diastolic)) {
    return null;
  }
  if (systolic < ranges.pressureSystolicMin || diastolic < ranges.pressureDiastolicMin) return 'low';
  if (systolic > ranges.pressureSystolicMax || diastolic > ranges.pressureDiastolicMax) return 'high';
  return 'ok';
}

export function glucoseStatus(
  value: number | null | undefined,
  unit: GlucoseUnit,
  ranges: VitalRanges = DEFAULT_VITAL_RANGES
): VitalStatus | null {
  if (value == null || !Number.isFinite(value) || value <= 0) return null;
  const mgDl = unit === 'mmol/L' ? value * MG_DL_PER_MMOL_L : value;
  if (mgDl < ranges.glucoseMin) return 'low';
  if (mgDl > ranges.glucoseMax) return 'high';
  return 'ok';
}
