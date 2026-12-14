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
