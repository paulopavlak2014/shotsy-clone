import { db, runMigrations } from './index';

export async function migrate() {
  console.log('🔄 Running migrations...');
  runMigrations();
  console.log('✅ Migrations complete');
}

if (require.main === module) {
  migrate().catch(console.error);
}