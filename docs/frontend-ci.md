# Frontend CI

Реализация первого шага автоматических проверок, 03.12.2026. Ветка поставки: codex/frontend-ci. Ниже зафиксированы локальные проверки; фактический результат GitHub Actions нужно проверять в соответствующем PR и запуске, не подменяя его локальными результатами.

## Запуск

Workflow .github/workflows/frontend-ci.yml запускается на pull_request, push в main и вручную через workflow_dispatch. Фильтров путей нет, чтобы будущая обязательная проверка не оставалась ожидающей на PR только с документацией. Новый запуск отменяет устаревший запуск того же PR/ref.

Одна проверка: Frontend tests and build, Ubuntu 24.04, Node 24.12.0, максимум 15 минут. Команды из services/frontend, последовательно:

    npm ci --legacy-peer-deps --no-audit --no-fund
    npm test
    node tests/buildFrontendCi.mjs

Установка использует существующий package-lock.json, включая devDependencies. legacy-peer-deps соответствует действующей установке проекта; версии зависимостей и lock-файл не меняются. npm-аудит не является частью этого job. Кешируется npm cache, не node_modules; ключ использует frontend lock-файл.

Ненулевой код установки, теста или сборки завершает job ошибкой. continue-on-error и подавления ошибок нет. Исходники checkout имеют contents:read, persist-credentials:false. Используются обычные pull_request, а не pull_request_target. Рабочие secrets и environment не запрашиваются.

Официальные actions/checkout и actions/setup-node закреплены полными SHA тега v7, прочитанными из upstream 03.12.2026. При обновлении Actions SHA нужно обновлять явно. Документация upstream:
https://github.com/actions/checkout/blob/v7/README.md
https://github.com/actions/setup-node/blob/v7/README.md

## Сборка

buildFrontendCi.mjs собирает настоящий index.html и src приложения существующими react/tailwind плагинами:

- configFile:false — не загружает локальную конфигурацию Vite;
- envDir:false — не читает .env;
- отдельный неиспользуемый envPrefix исключает наследуемые VITE_*;
- результат только в игнорируемом services/frontend/dist/frontend-ci;
- emptyOutDir:false — локальный запуск не удаляет уже существующее содержимое каталога.

Это проверка компиляции без рабочих интеграционных настроек, а не артефакт деплоя. Она не запускает сайт, Django, БД, миграции, Docker или внешние прикладные API. Не проверяет рабочие OAuth/платёжные настройки и browser E2E.

## Фактические локальные проверки

Из tracked-файлов frontend и нового build runner создана отдельная копия без node_modules и .env. Установка выполнялась с пустыми пользовательским/глобальным npm-конфигами, через публичный registry.npmjs.org:

- npm ci --legacy-peer-deps --no-audit --no-fund: exit 0, 393 пакета;
- npm test: 220 passed, без skip/xfail, exit 0;
- node tests/buildFrontendCi.mjs: exit 0;
- искусственный падающий тест только в отдельной копии: npm test вернул ненулевой код;
- искусственно отсутствующий импорт только в отдельной копии: сборка вернула ненулевой код;
- искусственные .env и наследуемый VITE_API_URL с контрольной строкой: сборка прошла, контрольная строка отсутствует в JS-результате;
- искусственные поломки и файл .env удалены из отдельной копии после проверки;
- YAML разобран PyYAML BaseLoader, проверены события, команды, права и отсутствие continue-on-error;
- git diff --check.

Локальная ОС — Windows, Node 24.12.0 / npm 11.6.2. Это не запуск Ubuntu runner или job на GitHub. Их результат нужно подтвердить после публикации workflow в PR. Существующие предупреждения DaisyUI @property и большого JS bundle остались.

## Границы

Backend CI добавлен отдельным workflow — см. [backend-ci.md](backend-ci.md). Browser E2E не входит в эти jobs; обязательность проверок на main настраивается отдельно после подтверждённых запусков. deploy.yml не изменён: автоматический VPS-деплой не включается. Перед установкой required status check сначала убедиться, что реальный GitHub job появился и проходит.

Первый GitHub-запуск подтвердил установку и 220 тестов, но сборка Linux обнаружила прежнее несовпадение регистра: Navbar импортировал NotificationBell, а Git хранил Notificationbell.jsx. Исправлено только имя файла на NotificationBell.jsx; содержимое и поведение компонента не менялись. Зависимости, модели, миграции, рабочие сервисы и БД не менялись. Итог следующего запуска проверяется в PR.
