// Базовый сценарий прав. h — стенд harness.mjs:
//   h.createUser({ email })  → uuid пользователя (профиль создаст триггер)
//   h.asUser(uid, sql, params) / h.asAnon(sql) / h.q(sql) (как postgres, мимо RLS)
//   h.rejects(promise, /regex/ | { message, detail }) · h.assert (node:assert/strict) · h.log(text)

export default async function rights(h) {
  const [alice, bob] = await Promise.all(['alice', 'bob'].map((n) => h.createUser({ email: `${n}@test.local` })));

  // anon не видит таблицы и не вызывает RPC
  for (const t of ['profiles']) {
    await h.rejects(h.asAnon(`select 1 from public.${t} limit 1`), /permission denied/);
  }
  await h.rejects(h.asAnon(`select public.api_rate_hit('ai')`), /permission denied/);
  h.log('anon: нет доступа');

  // каждый видит только свой профиль
  const seen = await h.asUser(alice, 'select id from public.profiles');
  h.assert.deepEqual(seen.rows.map((r) => r.id), [alice]);
  h.log('профили: только свой');

  // чужой профиль не обновить
  const upd = await h.asUser(alice, `update public.profiles set display_name = 'x' where id = $1 returning id`, [bob]);
  h.assert.equal(upd.rowCount, 0);

  // лимит API срабатывает
  for (let i = 0; i < 6; i++) h.assert.equal((await h.asUser(alice, `select public.api_rate_hit('ai') ok`)).rows[0].ok, true);
  h.assert.equal((await h.asUser(alice, `select public.api_rate_hit('ai') ok`)).rows[0].ok, false);
  h.log('лимит API: 7-й запрос отклонён');
}
