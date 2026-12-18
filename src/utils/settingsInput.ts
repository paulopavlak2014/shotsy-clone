export interface NumberSettingRules {
  allowZero?: boolean;
  max?: number;
}

/**
 * Converte o texto digitado num campo numérico de configuração em número.
 *
 * Devolve `null` quando o texto não representa um valor válido (vazio, parcial
 * ou negativo): nesses casos o campo deve apenas manter o rascunho local e
 * voltar ao valor salvo ao sair, sem gravar nada. Aceita vírgula decimal.
 */
export function parseNumberSetting(text: string, rules: NumberSettingRules = {}): number | null {
  const normalized = text.trim().replace(',', '.');
  if (!normalized) return null;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  if (!rules.allowZero && parsed === 0) return null;
  return rules.max != null ? Math.min(rules.max, parsed) : parsed;
}
