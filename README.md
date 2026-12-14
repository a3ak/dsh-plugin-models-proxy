<p align="center">
  <img src="icon.svg" width="72" height="72" alt="Models Proxy icon">
</p>

<h1 align="center">Models Proxy for DeepSeek Harness</h1>

<p align="center">
  Настройка общего HTTP-прокси для DSH и подключение моделей ChatGPT по подписке.<br>
  Configure a shared HTTP proxy for DSH and connect ChatGPT subscription models.
</p>

<p align="center">
  <img alt="DSH 0.3.0-rc.2" src="https://img.shields.io/badge/DSH-0.3.0--rc.2-4d6bfe">
  <img alt="Node.js ^24.22.3 || >=26.13.1" src="https://img.shields.io/badge/Node.js-%5E24.22.3%20%7C%7C%20%3E%3D26.13.1-339933?logo=node.js&logoColor=white">
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-blue"></a>
</p>

![Общий прокси DSH и отдельный маршрут ChatGPT](docs/preview.svg)

## Русский

### Что делает плагин

**Models Proxy** добавляет в DeepSeek Harness две возможности:

1. **Общий HTTP-прокси для DSH.** Через него можно направить поддерживаемые сетевые запросы DSH: запросы моделей, веб-поиск, HTTP-подключения MCP и другие запросы, использующие стандартный сетевой механизм DSH.
2. **Модели ChatGPT по подписке.** Можно войти в аккаунт ChatGPT через OAuth и использовать доступные модели Codex в обычном списке моделей DSH. API-ключ и отдельная оплата OpenAI API не нужны.

В настройках можно включить прокси для всего поддерживаемого трафика DSH или только для ChatGPT.

### Основные возможности

- настройка адреса, имени пользователя и пароля прокси прямо в интерфейсе DSH;
- проверка соединения до сохранения настроек;
- четыре варианта подключения ChatGPT: общий прокси, текущий маршрут DSH, прямое соединение или отдельный прокси;
- строгая защита от обхода прокси: если выбранный прокси не работает, запрос завершается ошибкой и не отправляется напрямую;
- вход в ChatGPT через OAuth 2.0 + PKCE;
- автоматическое обновление токена входа;
- остаток 5-часовой и недельной квоты ChatGPT из заголовков ответа, со временем сброса и обратным отсчётом;
- по желанию — автоматическое продолжение того же чата после сброса лимита (задержка 5–15 с);
- потоковые ответы и работа с инструментами DSH;
- передача изображений в Codex, если выбранная модель поддерживает vision;
- выбор уровня рассуждения: Off, Low, Medium, High или Extra high;
- хранение паролей и токенов только в защищённом хранилище учётных данных DSH;
- переключение языка страницы плагина (русский или английский) прямо в настройках;
- интерфейс на русском и английском языках.

### Требования

| Компонент | Требование |
|---|---|
| DeepSeek Harness | `0.3.0-rc.2` или новее в ветке `0.3.x` |
| Node.js | `24.22.3` (ветка `24.x`) или `26.13.1` и новее |
| Аккаунт | Подписка ChatGPT с доступом к моделям Codex |
| Прокси | HTTP- или HTTPS-адрес прокси |

SOCKS- и PAC-настройки напрямую не поддерживаются.

### Установка из GitHub

1. Откройте в DSH раздел **Plugins**.
2. Нажмите **Add plugin**.
3. Укажите адрес Git-репозитория:

   ```text
   https://github.com/a3ak/dsh-plugin-models-proxy.git
   ```

4. Подтвердите установку.
5. Откройте карточку **Models proxy / Прокси моделей**.

При желании репозиторий можно сначала скачать и добавить как локальную папку:

```bash
git clone https://github.com/a3ak/dsh-plugin-models-proxy.git
```

Затем выберите папку `dsh-plugin-models-proxy` через **Plugins → Add plugin**.

### Язык страницы плагина

Над описанием на странице плагина есть переключатель **Язык страницы плагина**:

- **Как в DSH** — страница следует языку, выбранному в **Settings → General → Language**;
- **Русский** и **English** — фиксируют язык страницы плагина.

Выбор сохраняется в настройках плагина и действует для этого профиля DSH. Он меняет только страницу плагина: карточка в разделе **Plugins** и страница подробного описания по-прежнему следуют общей настройке языка DSH.

### Настройка общего прокси для DSH

1. Откройте страницу **Models proxy**.
2. В разделе общего прокси укажите адрес, например:

   ```text
   http://127.0.0.1:8080
   ```

3. Если прокси требует авторизацию, укажите имя пользователя и пароль.
4. Нажмите **Test connection**, чтобы проверить введённые данные.
5. Включите **Проксировать весь совместимый HTTP-трафик DSH**.
6. Сохраните настройки.

Локальные адреса (`localhost`, `127.0.0.1` и `::1`) не отправляются через прокси. Благодаря этому продолжают работать интерфейс DSH, локальные серверы и возврат из окна входа ChatGPT.

Если выключить общий прокси, DSH вернётся к сетевым настройкам, с которыми был запущен.

### Прокси только для ChatGPT

Чтобы остальной трафик DSH шёл как раньше, а ChatGPT работал через прокси:

1. Оставьте общий переключатель прокси выключенным.
2. Заполните адрес общего прокси.
3. В настройках ChatGPT выберите маршрут **Global / Общий**.
4. Проверьте соединение и сохраните настройки.

Можно также выбрать **Custom / Отдельный** и задать другой прокси только для ChatGPT.

### Варианты подключения ChatGPT

| Вариант | Что происходит |
|---|---|
| `global` | ChatGPT использует адрес и учётные данные из раздела общего прокси. Общий переключатель можно оставить выключенным. |
| `environment` | ChatGPT использует текущие сетевые настройки DSH. Если общий прокси включён, запрос идёт через него. |
| `direct` | Только ChatGPT подключается напрямую, без прокси. |
| `custom` | ChatGPT использует отдельный адрес, имя пользователя и пароль прокси. |

Для вариантов `global` и `custom` действует строгое правило: если адрес не указан, введён неверно или прокси недоступен, запрос завершается ошибкой. Плагин не отправляет такой запрос напрямую.

### Подключение ChatGPT

1. Выберите и проверьте вариант подключения ChatGPT.
2. Нажмите **Sign in**.
3. Нажмите **Открыть страницу входа** или скопируйте ссылку и откройте её в браузере.
4. Войдите в аккаунт ChatGPT.
5. Если браузер не смог автоматически завершить вход, скопируйте итоговый адрес страницы и вставьте его в поле возврата на странице плагина.
6. Выберите модель ChatGPT в обычном списке моделей DSH.

Плагин автоматически обновляет токен до окончания его срока действия. Для ручного обновления остаётся кнопка **Refresh token**.

### Лимиты ChatGPT и авто-продолжение

Лимиты показываются прямо в карточке **ChatGPT** (отдельной карточки нет). После каждого ответа модели плагин читает заголовки Codex `x-codex-primary-*` и `x-codex-secondary-*` и обновляет две плашки: **5-часовой лимит** и **Недельный лимит**. На каждой видны остаток в процентах, полоса заполнения, время сброса и обратный отсчёт.

Дополнительных запросов для этого не делается: данные приходят вместе с обычным обращением к модели, поэтому проценты настоящие, а не оценка. Пока в этом процессе DSH не было ни одного ответа, плашки сообщают, что данных ещё нет. План и длина окна дополнительно берутся из тела ответа 429, когда лимит исчерпан.

Переключатель **Продолжать чат автоматически после сброса лимита** по умолчанию выключен. Настроек всего две: сам переключатель и слово продолжения (по умолчанию «продолжи»). Задержка не настраивается — это случайные 5–15 секунд после времени сброса. Когда лимит возвращается, плагин отправляет это слово в тот же чат. Продолжается только чат, упёршийся в лимит; у каждого чата один таймер, отменять все запланированные продолжения можно кнопкой в карточке.

Ограничения: автоматика живёт в процессе DSH, поэтому после перезапуска DSH запланированное продолжение не сохраняется; если отправка не удалась, ошибка видна в карточке и повтор не выполняется.

### Модели

Начальный список содержит модели, которые были проверены разработчиком:

- `gpt-6.1-sol`
- `gpt-6-sol`
- `gpt-5.6-sol`
- `gpt-5.6-luna`

Доступность зависит от аккаунта и подписки. Список моделей можно изменить в настройках плагина. Наличие названия модели в настройках не гарантирует, что она доступна вашему аккаунту.

### Безопасность

- Пароли прокси и токены ChatGPT не сохраняются в обычном файле настроек плагина.
- Интерфейс получает только информацию о том, сохранён ли пароль, но не сам пароль.
- Выбранный неработающий прокси не может быть незаметно обойдён прямым соединением.
- Файлы окружения, профили DSH, токены, ключи и журналы исключены из Git.

### Ограничения

- Поддерживается только ChatGPT. Другие сервисы входа по подписке не добавлены.
- Доступны модели Codex, а не обычный веб-чат ChatGPT.
- Доступность моделей и ограничения использования зависят от аккаунта.
- Vision-модели каталога принимают изображения пользователя и скриншоты из результатов инструментов. Плагин передаёт байты вложений в Codex, а не заменяет их описанием. Для id вне каталога возможности не объявляются, поэтому DSH не блокирует изображения; GPT-5.3 Codex Spark остаётся текстовой моделью.
- Некоторые сторонние библиотеки создают собственные сетевые подключения и поэтому могут не использовать общий прокси DSH.
- Отдельные рабочие процессы Node.js могут иметь собственные сетевые настройки.

---

## English

### What this plugin does

**Models Proxy** adds two related features to DeepSeek Harness:

1. **A shared HTTP proxy for DSH.** Supported DSH traffic—model requests, web search, HTTP MCP connections, and other requests using the standard DSH networking path—can use one proxy configured from the DSH interface.
2. **ChatGPT subscription models.** Sign in to ChatGPT with OAuth and use available Codex models from the normal DSH model selector. No OpenAI API key or separate API billing is required.

You can proxy all supported DSH traffic or ChatGPT traffic only.

### Main features

- configure the proxy address, username, and password in the DSH interface;
- test the entered values before saving them;
- choose a shared proxy, the current DSH route, a direct connection, or a separate proxy for ChatGPT;
- strict protection against proxy bypass: when the selected proxy is broken, the request fails instead of being sent directly;
- ChatGPT sign-in with OAuth 2.0 + PKCE;
- automatic sign-in token renewal;
- 5-hour and weekly ChatGPT quota left, read from response headers, with reset time and a countdown;
- optional automatic continuation of the same chat after the limit resets (5–15 s delay);
- streaming responses and DSH tool support;
- user images and tool screenshots sent to Codex for vision models;
- native reasoning choices: Off, Low, Medium, High, and Extra high;
- passwords and tokens stored only in DSH Credentials;
- a page-language switch (Russian or English) inside the plugin settings;
- English and Russian user interfaces.

### Requirements

| Component | Requirement |
|---|---|
| DeepSeek Harness | `0.3.0-rc.2` or newer in the `0.3.x` line |
| Node.js | `24.22.3` (the `24.x` line) or `26.13.1` and newer |
| Account | A ChatGPT subscription with access to Codex models |
| Proxy | An HTTP or HTTPS proxy URL |

SOCKS and PAC configurations are not supported directly.

### Install from GitHub

1. Open **Plugins** in DSH.
2. Select **Add plugin**.
3. Enter the Git repository URL:

   ```text
   https://github.com/a3ak/dsh-plugin-models-proxy.git
   ```

4. Confirm the installation.
5. Open the **Models proxy** plugin card.

You can also clone the repository and add its local folder:

```bash
git clone https://github.com/a3ak/dsh-plugin-models-proxy.git
```

Then select the `dsh-plugin-models-proxy` folder through **Plugins → Add plugin**.

### Plugin page language

A **Plugin page language** switch sits above the description on the plugin page:

- **DSH language** follows the language selected in **Settings → General → Language**;
- **Русский** and **English** pin the plugin page language.

The choice is saved in the plugin settings and applies to this DSH profile. It changes only the plugin page: the **Plugins** card and the detail page still follow the global DSH language setting.

### Configure a shared proxy for DSH

1. Open the **Models proxy** page.
2. Enter the shared proxy address, for example:

   ```text
   http://127.0.0.1:8080
   ```

3. Enter a username and password if the proxy requires them.
4. Select **Test connection** to check the entered values.
5. Enable **Proxy all compatible DSH HTTP traffic**.
6. Save the settings.

Local addresses (`localhost`, `127.0.0.1`, and `::1`) always connect directly. This keeps the DSH interface, local servers, and the ChatGPT sign-in return address working.

When the shared proxy is disabled, DSH returns to the network settings it had at startup.

### Proxy ChatGPT only

To keep the rest of DSH unchanged while routing ChatGPT through a proxy:

1. Leave the shared proxy switch disabled.
2. Enter the shared proxy address.
3. Select **Global** as the ChatGPT route.
4. Test the connection and save the settings.

Alternatively, select **Custom** to configure a different proxy for ChatGPT only.

### ChatGPT connection routes

| Route | Behavior |
|---|---|
| `global` | Uses the address and credentials from the shared proxy section. The shared proxy switch may remain disabled. |
| `environment` | Uses the current DSH network route. If the shared proxy is enabled, the request uses it. |
| `direct` | Connects ChatGPT directly without a proxy. |
| `custom` | Uses a separate proxy address, username, and password for ChatGPT. |

The `global` and `custom` routes are strict. A missing, invalid, or unavailable proxy causes the request to fail. The plugin does not send that request directly.

### Connect ChatGPT

1. Select and test the ChatGPT connection route.
2. Select **Sign in**.
3. Select **Open sign-in page**, or copy the link and open it in a browser.
4. Sign in to your ChatGPT account.
5. If the browser cannot finish the local return automatically, copy the final page address and paste it into the return field on the plugin page.
6. Select a ChatGPT model from the normal DSH model list.

The plugin renews the sign-in token before it expires. A **Refresh token** button remains available for manual renewal.

### ChatGPT limits and auto-continue

Limits appear inside the existing **ChatGPT** card (there is no separate card). After every model response the plugin reads the Codex headers `x-codex-primary-*` and `x-codex-secondary-*` and updates two cards: **5-hour limit** and **Weekly limit**. Each shows the quota left as a percentage, a progress bar, the reset time, and a countdown.

No extra requests are made: the data arrives with a normal model call, so the percentages are reported values rather than estimates. Until this DSH process has seen a response, the cards say that data is not available yet. The plan and window length still come from the 429 body when the limit is exhausted.

The **Continue the chat automatically after the limit resets** switch is off by default. There are only two settings: the switch and the continuation word (default `продолжи`). The delay is not configurable; it is a random 5–15 s after the reset time. When the limit is hit, the plugin sends that word into the same chat. Only the chat that hit the limit is continued; each chat has one timer, and a button in the card cancels every scheduled continuation.

Limitations: automation lives in the DSH process, so a pending continuation does not survive a DSH restart; if delivery fails, the card shows the error and nothing retries.

### Models

The initial list contains models verified by the developer:

- `gpt-6.1-sol`
- `gpt-6-sol`
- `gpt-5.6-sol`
- `gpt-5.6-luna`

Availability depends on the account and subscription. You can change the model list in the plugin settings. A model name in the settings does not guarantee access for your account.

### Security

- Proxy passwords and ChatGPT tokens are not stored in the normal plugin settings file.
- The interface only learns whether a password exists; it does not receive the password itself.
- A broken selected proxy cannot be silently bypassed with a direct connection.
- Environment files, DSH profiles, tokens, keys, and logs are excluded from Git.

### Limitations

- Only ChatGPT is supported. Other subscription sign-in providers are not included.
- The plugin provides Codex models, not the regular ChatGPT web interface.
- Model availability and usage limits depend on the account.
- Catalog vision models accept user images and screenshots from tool results. The plugin sends attachment bytes to Codex, not a text description. Ids outside the catalog leave their capabilities undeclared, so DSH does not block images; GPT-5.3 Codex Spark stays text-only.
- Some third-party libraries create their own network connections and may not use the shared DSH proxy.
- Separate Node.js worker processes may have their own network settings.

## Development

```bash
npm test
npm run check
git diff --check
```

- `npm test` runs the automated tests.
- `npm run check` checks the JavaScript files for syntax errors.

## License

Released under the [MIT License](LICENSE).

> This is an independent project. It is not an official OpenAI or DeepSeek product. ChatGPT, OpenAI, and DeepSeek are trademarks of their respective owners.
