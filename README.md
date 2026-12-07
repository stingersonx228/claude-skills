# claude-skills

Скиллы для Claude Code, собранные по итогам хакатона «Тайный Санта» (Next.js + Supabase + Vercel, декабрь 2026).

| Скилл | Когда срабатывает | Что делает |
|---|---|---|
| [hackathon-sprint](hackathon-sprint/SKILL.md) | хакатон, ТЗ, дедлайн, защита, жюри | Таблица баллов из ТЗ, план от дедлайна назад, порядок «все бонусы минимально, потом шлифовка», демо-кит, подготовка защиты, уроки |
| [supabase-next-starter](supabase-next-starter/SKILL.md) | новый проект на Next.js + Supabase, RLS/RPC, тесты прав | Готовые файлы (SSR-клиенты, proxy, ошибки, демо-вход, ИИ с фолбэком, лимиты), правила безопасной схемы, тесты прав на встроенном Postgres |
| [jury-audit](jury-audit/SKILL.md) | «проверь по ТЗ», «что скажет жюри», перед заморозкой | Построчная сверка с ТЗ на проде, красная команда, отчёт с дешёвыми баллами, субагенты-жюри |

## Установка

```bash
git clone git@github.com:stingersonx228/claude-skills.git ~/PROJECTS/claude-skills
for s in hackathon-sprint supabase-next-starter jury-audit; do ln -s ~/PROJECTS/claude-skills/$s ~/.claude/skills/$s; done
```

## Тесты

У каждого скилла есть случаи в `evals/` в формате `claude plugin eval`:

```bash
cd hackathon-sprint && claude plugin eval . --allow-tools Write,Edit,Bash
```

Прогоны платные (реальные запросы к модели). Для `jury-audit` положи ТЗ в `evals/santa-prod-vs-tz/files/`.

`supabase-next-starter/assets/supabase/tests/harness.mjs` взят из [BeeSting](https://github.com/stingersonx228/BeeSting) (pg-harness).
