// pnpm test:db — все миграции по порядку на встроенном Postgres с ролями Supabase, потом сценарии прав.
// Прод не трогает. Нужны devDependencies: embedded-postgres, pg.
// Сценарий — файл supabase/tests/<имя>.mjs с `export default async function (h) {...}`; добавь его в список.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';

const migrations = readdirSync('supabase/migrations').filter((f) => f.endsWith('.sql')).sort()
  .map((f) => `supabase/migrations/${f}`).join(',');
const scenarios = ['supabase/tests/rights.mjs'];

for (const [i, scenario] of scenarios.entries()) {
  const args = ['supabase/tests/harness.mjs', '--repo', '.', '--migrations', migrations, '--scenario', scenario];
  if (i > 0) args.push('--no-audit');
  const r = spawnSync(process.execPath, args, { stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status ?? 1);
}
