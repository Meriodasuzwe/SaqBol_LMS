# SaqBol_LMS — инструкции для Codex, Antigravity и других агентов

SaqBol LMS — исходная учебная платформа и имя репозитория. KazMagistr — развиваемый здесь продукт подготовки к комплексному тестированию для поступления в магистратуру Казахстана. Цель — стабильный запуск для первых пользователей, начальный фокус — M094. Не создавай отдельную папку KazMagistr и не переименовывай репозиторий, приложения или модели ради бренда.

## Перед работой

1. Прочитай этот файл и задачу владельца. У агентов нет общей памяти. Проверь корень и ветку через `git rev-parse --show-toplevel` и `git status -sb`, затем `git diff`, `git diff --cached` по нужным путям и список новых файлов. Не открывай секреты, `.env` или реальные данные пользователей.
2. Найди действующий маршрут, обработчик, модель и тесты по задаче. Сверяй прошлые отчёты и планы с текущим кодом. Определи наблюдаемый результат и критерии готовности. Уточняй только существенные неоднозначности, которые нельзя разрешить по репозиторию.
3. Выполняй порученное без повторных подтверждений. Сохраняй архитектуру и стиль проекта. Ограничь изменения минимальным законченным решением без попутного рефакторинга, новых зависимостей и функций. Проверь результат до перехода к другой задаче.
4. Сохраняй чужие изменения. Для параллельной работы используй отдельные Git worktree или копии. Не включай посторонние файлы в коммит. Переключение веток, публикацию, слияние, изменение рабочих данных и деплой выполняй только в рамках поручения.

## Карта проекта

- `docker-compose.yml` и `docker-compose.local.yml` — сервисы и локальный HTTP. `nginx/default.conf` направляет `/` во frontend, `/api/` в Django со снятием префикса. База — PostgreSQL 15. В Compose также есть Prometheus и Grafana. Отдельный FastAPI-код в `services/ai_service/` не входит в основной запуск.
- `services/frontend/src/` — React, Vite, Tailwind CSS, DaisyUI. Маршруты в `App.jsx`, запросы в `api.js`, переводы в `i18n.js`. Активный конструктор — `CourseBuilder/CourseBuilder.jsx`. Банк — `question-bank/`, тест курса — `QuizPage.jsx`, пробник — `/exams` и `exams/` (вход через `ExamPage.jsx`, состояние в `examSession.js`).
- `services/core_service/` — Django 4.2 и DRF. От `core/urls.py` переходи в `users/`, `courses/`, `quizzes/`, `analytics/`. Для пробника смотри `quizzes/exam_urls.py`, `exam_views.py`, `exam_services.py`, `exam_serializers.py`, модель `ExamAttempt` в `quizzes/models.py`. Конфигурации и подбор — `exam_config.py`, `exam_blueprint.py`, `exam_bank_selection.py` в том же каталоге.
- `README.md` — запуск, `PRODUCT.md` — контекст продукта. В `docs/` начни с `exam-attempt-lifecycle.md`, `exam-bank-blueprint.md`, `exam-answer-recovery.md`, `quiz-submission-recovery.md`, `question-bank.md`. Команды CI сверяй с `docs/backend-ci.md`, `docs/frontend-ci.md` и `.github/workflows/*-ci.yml`.

## Что защищать в первую очередь

- Различай тренировку курса и пробник. Правила баллов, квоты и дедлайны сверяй с требованиями, `quizzes/grading.py`, конфигурацией и тестами. Не изобретай правила и не меняй их ради прохождения тестов.
- Проверяй права на сервере, принадлежность попытки и отсутствие ключей ответов и объяснений в данных до сдачи. Сохраняй снимок попытки и историю при изменении источника вопросов.
- Для сохранения и завершения проверяй повтор запроса, обрыв связи, устаревшую ревизию, перезагрузку и истечение времени. Ответы не должны теряться, повтор сдачи не должен создавать второй результат.

## Команды и условия

Ниже команды из конфигурации проекта и CI. В отчёте отмечай только фактически выполненные запуски.

**Корень репозитория, локальный сайт.** Нужны Docker с Linux-контейнерами, Compose, настроенное локальное окружение и свободные порты. Проверь целевую копию и БД до запуска. Старт `core_service` автоматически выполняет `migrate` и `collectstatic`. Не используй этот запуск для изолированных тестов и не удаляй volumes.

```sh
docker compose -f docker-compose.yml -f docker-compose.local.yml up -d --build --wait --wait-timeout 180 db_core core_service frontend nginx
```

Проверь `http://localhost/` и `http://localhost/api/health/`. В корне при работающем локальном backend доступны системная проверка `docker compose exec core_service python manage.py check` и проверка неприменённых миграций `docker compose exec core_service python manage.py migrate --check`.

**Корень, backend, PowerShell.** Нужен локальный образ `saqbol_lms-core_service:latest` с зависимостями из `services/core_service/requirements.txt` (сборка описана в `.github/workflows/backend-ci.yml`). Изолированный набор CI использует SQLite в памяти и явный список тестов. Добавляя тест или вложенный модуль, проверь включение в `tests/run_training_audit.py` внутри сервиса. Обычный `pytest` по умолчанию берёт `core.settings`.

```powershell
docker run --rm --pull never --network none --read-only --tmpfs /tmp:rw,nosuid,nodev,size=256m --mount "type=bind,source=$((Resolve-Path services/core_service).Path),target=/source,readonly" --entrypoint python saqbol_lms-core_service:latest /source/tests/run_training_audit.py
```

Для конкурентного завершения пробника из корня в PowerShell с Docker и локальными образами backend и `postgres:15` запускай `./services/core_service/tests/run_exam_lifecycle_concurrency.ps1`. Остальные сценарии PostgreSQL перечислены в backend CI.

**Каталог `services/frontend/`.** В CI используется Node.js 24.12.0 и npm. Для чистой установки по lock-файлу — `npm ci --legacy-peer-deps` (режим проекта). С установленными dev-зависимостями запускай `npm test` и `node tests/buildFrontendCi.mjs` (сборка без локальных env-файлов). Обычная Vite-сборка — `npm run build`. Есть `eslint.config.js`, но нет скрипта `lint` и объявленного набора зависимостей ESLint. Не устанавливай их попутно.

## Проверка и передача

Подбирай проверки по риску. Для исправления по возможности воспроизведи сбой до правки и повтори сценарий после. Проверяй поведение через API, БД или интерфейс на искусственных данных. Поиск строки в исходнике не доказывает работоспособность. Для документации сверь пути и команды с файлами. В корне выполни `git diff --check` и `git status -sb`, отдельно проверь новые файлы.

В итоговом отчёте по-русски простыми словами укажи ветку, что изменилось для пользователя, затронутые файлы, команды и результаты. Отдели пройденные проверки от упавших, незапущенных и заблокированных. Назови ограничения, открытые вопросы и что осталось следующему агенту. Различай состояние рабочей копии, GitHub, localhost и production.
