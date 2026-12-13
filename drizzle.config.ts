import type { Config } from 'drizzle-kit';

/**
 * Configuração do Drizzle Kit (ferramenta de desenvolvimento).
 *
 * As migrations usadas em runtime são escritas à mão em
 * `src/db/migrations.ts` e compartilhadas entre o app nativo
 * (expo-sqlite) e a web (sql.js). Este arquivo existe para dar suporte
 * a `db:generate` e `db:studio`.
 *
 * Observação: `better-sqlite3` é um módulo nativo. Rode
 * `pnpm approve-builds` (ou `npm rebuild better-sqlite3`) para habilitá-lo.
 */
export default {
  schema: './src/db/schema.ts',
  out: './src/db/drizzle',
  driver: 'better-sqlite',
  dbCredentials: {
    url: './shotsy.db',
  },
  verbose: true,
  strict: true,
} satisfies Config;
