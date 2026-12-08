# Контекст работы над проектом

Долгоживущий контекст и обязательные правила для плагина **dsh-plugin-models-proxy**
(DSH 0.2.2-rc.5, профиль `desktop`). Читать перед изменениями. Файл версионируется в Git.

## Требования пользователя

1. **Только проверенные модели.** Список по умолчанию — id, реально работающие на текущем
   аккаунте. Каталог известных моделей ≠ доступность; непроверенное не выдавать за проверенное.
2. **Нативное управление уровнем рассуждения.** Для Codex объявлять точные `reasoning.efforts`,
   `defaultEffort` и передавать выбор на провод (`off → none`, остальные как есть, `summary: auto`).
3. **Предзаполнять всё, что можно.** Пользователь не должен разбираться в OAuth Client ID и
   redirect URI; значения предзаполнены, ручное переопределение остаётся.
4. **Прокси.** Общий HTTP-прокси + маршрут провайдера (`global`, `environment`, `direct`, `custom`).
   **Test connection** проверяет несохранённые значения. Пароли — только в credentials.
5. **Вход без прокси в браузере.** После **Sign in** — кнопки **«Открыть страницу входа»**, затем
   **«Скопировать ссылку»**; сырое поле со ссылкой не показывать. Callback URL можно вставить вручную.
6. **Только ChatGPT.** Другие провайдеры в плагине не поддерживаются. Не добавлять новых
   провайдеров, адаптеры или настройки без явного нового требования пользователя.
7. **Токен продлевается сам, кнопка остаётся.** Фоновая проверка, упреждающее обновление, единый
   in-flight refresh на провайдера. Записи должны быть JSON-представимыми: без `undefined`/`NaN`/
   функций, иначе credentials-local отклоняет запись.
8. **Сломанный прокси обязан ломать модели.** Пустой URL или недоступный прокси у выбранного
   `custom`/`global` → ошибка. Запрещён откат на `environment`/`direct`.
9. **Строго OAuth-подписка.** API-ключи и платный API не предлагать как замену OAuth.
10. **Git.** Изменения версионируются; `AGENTS.md` и `README.md` входят в репозиторий. Секреты,
    токены и конфигурацию профиля DSH в Git не добавлять.
11. **Лимиты и авто-продолжение.** Показывать факт лимита ChatGPT (`plan_type`,
    `limit_window_minutes`, время сброса) и уметь автоматически отправить инструкцию в тот же чат
    после `resets_at` + задержка 5–15 с. По умолчанию выключено.

## Архитектура

| Файл | Роль |
|---|---|
| `index.js` | Host-вход: регистрация адаптера `chatgpt`, каталог настраиваемых провайдеров, API страницы, реакция на `loader/volatile-update`. |
| `host/config.js` | `PROVIDERS`, `PROVIDER_DEFAULTS`, `MODEL_CATALOG`, `Config` (schemastery, volatile), `providerSettings`, `redirectUriOf`; реэкспорт прокси-хелперов. |
| `host/proxy-choice.js` | Режимы прокси, `proxySettingsFor` (жёсткий `unavailable`), `describeProxy`. |
| `host/record.js` | `jsonSafeRecord` для записей токенов. |
| `host/refresh-policy.js` | Окно и частота авто-обновления, `needsRefresh`. |
| `host/provider-error.js` | Классификация HTTP-ошибок провайдера. |
| `host/reasoning.js` | Метаданные уровней рассуждения Codex. |
| `host/models.js` | `modelsFor` / `resolvedModelInfo`. |
| `host/oauth.js` | OAuth/PKCE, loopback, обмен/refresh с блокировкой, авто-обновление, тесты прокси. |
| `host/api.js` | `/api/models-proxy/*` (+ legacy `/api/oauth-models/*`): state/settings/oauth/proxy-test, валидация. |
| `host/global-proxy*.js` | Process-wide dispatcher DSH из UI-настроек; lifecycle, fail-closed policy. |
| `host/adapters/chatgpt*.js` | Codex Responses adapter и wire-трансляция. |
| `host/usage-limits.js` | Разбор `usage_limit_reached`, границы задержки, текст ошибки лимита. |
| `host/auto-resume.js` | Один таймер на Session; `sessionController.prompt` в тот же чат. |
| `client/index.js` | Страница в `plugins.bundle.config`, локали `en`/`ru`. |
| `tests/`, `scripts/check-syntax.js` | Регрессии и проверка синтаксиса. |

Секреты: `oauth-models/secrets` (`globalProxyPassword`, `chatgptProxyPassword`); токен:
`oauth-models/chatgpt-token`. Страница видит только признаки наличия.

## OAuth и вход

- Публичный клиент Codex предзаполнен; loopback `127.0.0.1:1455/auth/callback`.
- Браузер сам не открывается; страница показывает redirect URI и кнопки (Открыть, затем Скопировать).
- Повторный клик и устаревшие callback не должны ломать вход: pending, история `recentAttempts` по
  `state`, понятные ошибки.
- `refresh()` — публичная точка с per-provider блокировкой; `getValidToken` обновляет заранее;
  фоновая проверка каждые 5 минут; ошибки фона видны на странице.
- `writeToken` всегда проходит через `jsonSafeRecord`.

## Прокси

- `global → globalProxyPassword`, `custom → chatgptProxyPassword`.
- Пустой URL у выбранного `custom`/`global` → `{ mode: 'unavailable' }`; `Transport.fetch` бросает
  ошибку, отката нет.
- `custom`/`global` используют `createRouteDispatcher` из `dsh-http-proxy` в паре с `undici.fetch`;
  глобальный `fetch` с этим dispatcher несовместим.
- `proxy/test` и `proxy/test-global` принимают несохранённые значения и сообщают route, статус,
  задержку и ошибку.

## Лимиты и авто-продолжение

- Источник данных — тело ответа 429 (`usage_limit_reached`): `plan_type`, `limit_window_minutes`,
  `resets_at`, `resets_in_seconds`. Проактивный остаток квоты ChatGPT в установленном SDK не
  раскрывается — не выдумывать процент и не опрашивать неизвестные эндпоинты.
- Сессию берём из `GenerateOptions.sessionId`, а не из догадок. Один таймер на Session; повторный
  ingest перевзводит его, второй чат получает свой.
- Отправка — только штатный `ctx.get('sessionController').prompt({ mode: 'queue', content: [text] })`.
  Не писать в лог сессии вручную и не создавать задачи планировщика.
- Включение по умолчанию `false`; задержка 5–15 с (по умолчанию 10); текст по умолчанию «продолжи».
  Выключенный переключатель только показывает лимит и ничего не отправляет.
- Сбой отправки фиксируется в состоянии страницы; повторно не пытаться. `dispose()` снимает таймеры.

## Инварианты

- `call_id` Codex ≤ 64 символов: sha256-проекция (37 символов).
- Токен работает только на chatgpt.com Codex-эндпоинтах.
- Секреты никогда не отправляются в браузер и не логируются.
- Конфиг профиля пользователя не перезаписывать без просьбы.
- Не оставлять диагностические маршруты; после проверок перезагружать плагин.
- HMR клиента не обещать без запущенного watcher.

## Ограничения

- Vision-модели каталога объявляют `inputModalities: ['text', 'image']`; Spark — `['text']`.
- Для id, которых нет в каталоге (например, `gpt-6.2-sol`), `inputModalities` **не объявлять**:
  `undefined` = «неизвестно», и DSH не блокирует изображения (`dsh-llm` проецирует в текст только при
  явно объявленном text-only). Нельзя возвращать fallback `['text']` — это и был баг.
- `chatgpt-images.js` читает durable-вложения только через `attachments.readImageRequest`, сохраняет размеры (как базовый `imageRequestTarget`) и передаёт `input_image` с data URL. Картинки пользователя и результаты инструментов не терять.
- Учитывать `offloaded: true`: только штатный placeholder, без чтения байтов. Не менять durable history, не логировать base64. Отсутствующее вложение/сервис — ошибка, а не незаметная текстовая замена.
- Codex не принимает `temperature`/`stop`.
- Веб-чат с OAuth-токеном недоступен; доступны только Codex-модели.
- Нет управления браузером: вёрстку проверять кодом/скриншотом пользователя.

## Проверки перед коммитом

1. `npm test`.
2. `npm run check`.
3. `git diff --check` и просмотр diff.
4. `curl http://127.0.0.1:<порт текущего GUI>/api/models-proxy/state` и legacy alias — маршрут активен.
5. После изменения модели — реальный запрос, иначе зафиксировать «не проверено».

## Git

- Ветка `main`, осмысленные коммиты, один шаг на коммит.
- `.gitignore` исключает профиль DSH, credentials, токены, ключи, логи; `AGENTS.md` версионируется.
- Перед коммитом проверить, что в индекс не попали секреты.
