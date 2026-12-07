// Дифференциальный тест анонимности. Одни и те же люди в двух группах с разными жеребьёвками,
// одинаковый сценарий с точки зрения каждого получателя. Всё, что видит участник, кроме его собственной
// пары (кому он дарит), обязано совпасть. Любое отличие означало бы, что ответы выдают, кто чей Санта.

const N = 5;
const PAIRINGS = [
  [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0]],
  [[0, 2], [2, 4], [4, 1], [1, 3], [3, 0]],
];
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
const TS = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})?/g;

async function buildGroup(h, users, pairing) {
  const g = (await h.asUser(users[0],
    `select * from public.create_group('Дифф', 1000, 'KZT', now() + interval '1 day', now() + interval '3 days')`)).rows[0];
  for (const u of users.slice(1)) await h.asUser(u, 'select * from public.join_group($1)', [g.invite_code]);
  const mids = [];
  for (const u of users) mids.push((await h.asUser(u, 'select public.get_my_member_id($1) id', [g.id])).rows[0].id);
  const chatOf = {};
  for (const [giver, receiver] of pairing) {
    const chat = (await h.q('insert into public.chats (group_id, receiver_member_id) values ($1, $2) returning id', [g.id, mids[receiver]])).rows[0].id;
    await h.q('insert into public.assignments (group_id, giver_member_id, receiver_member_id, chat_id) values ($1, $2, $3, $4)',
      [g.id, mids[giver], mids[receiver], chat]);
    chatOf[receiver] = { chat, giver };
  }
  await h.q(`update public.groups set status = 'drawn', drawn_at = now() where id = $1`, [g.id]);

  // Сценарий описан от лица получателя: Санта получателя r пишет ему одно и то же, r отвечает.
  for (let r = 0; r < N; r++) {
    const { chat, giver } = chatOf[r];
    await h.asUser(users[giver], 'select * from public.send_message($1, $2, gen_random_uuid())', [chat, `Привет, получатель ${r}`]);
    await h.asUser(users[r], 'select * from public.send_message($1, $2, gen_random_uuid())', [chat, 'Спасибо!']);
  }
  await h.asUser(users[chatOf[2].giver], 'select public.set_bought($1, true)', [g.id]);
  await h.asUser(users[3], 'select public.set_received($1, true)', [g.id]);
  return { gid: g.id, mids };
}

// Всё, что участник видит, кроме своей пары. id участников заменяются на номер человека,
// остальные id и время — на метки, чтобы сравнивать смысл, а не случайные значения.
async function view(h, users, grp, i) {
  const u = users[i];
  const santaChat = (await h.asUser(u, 'select * from public.get_santa_chat($1)', [grp.gid])).rows;
  const chatId = santaChat[0]?.chat_id;
  const data = {
    groups: (await h.asUser(u, 'select * from public.get_my_groups() where group_id = $1', [grp.gid])).rows
      .map((g) => { const copy = { ...g }; delete copy.has_assignment; return copy; }),
    members: (await h.asUser(u, 'select * from public.get_group_members($1)', [grp.gid])).rows,
    santaChat,
    santaChatRow: (await h.asUser(u, 'select * from public.chats where id = $1', [chatId])).rows,
    santaMessages: (await h.asUser(u, 'select author_role, body, client_id, created_at from public.messages where chat_id = $1 order by created_at', [chatId])).rows
      .map((m) => { const copy = { ...m }; delete copy.client_id; return copy; }),
    unreadAsRecipient: (await h.asUser(u, 'select as_recipient from public.get_unread_counts($1)', [grp.gid])).rows,
    notifications: (await h.asUser(u,
      `select kind, title, body, link, read_at, dedupe_key from public.notifications where group_id = $1 and kind <> 'message_to_santa' order by kind, created_at`,
      [grp.gid])).rows,
    progress: i === 0 ? (await h.asUser(u, 'select * from public.get_group_progress($1)', [grp.gid])).rows : null,
    reveals: (await h.asUser(u, 'select * from public.get_reveals($1)', [grp.gid])).rows,
    visiblePairs: (await h.asUser(u, 'select count(*)::int n from public.assignments where group_id = $1', [grp.gid])).rows,
  };
  const people = new Map(grp.mids.map((m, k) => [m, `человек${k}`]));
  users.forEach((uid, k) => people.set(uid, `пользователь${k}`));
  const tokens = new Map();
  return JSON.stringify(data)
    .replaceAll(grp.gid, 'ГРУППА')
    .replace(UUID, (id) => people.get(id) ?? (tokens.has(id) ? tokens.get(id) : (tokens.set(id, `id${tokens.size}`), tokens.get(id))))
    .replace(TS, 'ВРЕМЯ');
}

export default async function differentialTest(h) {
  const users = [];
  for (let i = 0; i < N; i++) users.push(await h.createUser({ email: `diff${i}@test.local` }));
  const groups = [];
  for (const p of PAIRINGS) groups.push(await buildGroup(h, users, p));

  // Проверка, что жеребьёвки и правда разные: хотя бы у одного человека другой получатель.
  const receivers = await Promise.all(groups.map(async (g) =>
    Promise.all(users.map(async (u) => (await h.asUser(u, 'select receiver_member_id from public.get_my_assignment($1)', [g.gid])).rows[0].receiver_member_id))));
  const differs = users.some((_, i) => groups[0].mids.indexOf(receivers[0][i]) !== groups[1].mids.indexOf(receivers[1][i]));
  h.assert.ok(differs, 'pairings are identical, test proves nothing');

  for (let i = 0; i < N; i++) {
    const a = await view(h, users, groups[0], i);
    const b = await view(h, users, groups[1], i);
    h.assert.equal(a, b, `participant ${i} sees a difference between two draws:\n${a}\n${b}`);
  }
  h.log('дифференциальный тест: при двух разных жеребьёвках каждый участник видит одно и то же, кроме своей пары');
}
