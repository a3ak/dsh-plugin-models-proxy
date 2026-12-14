/**
 * Models proxy settings page.
 *
 * Registered into the Plugins page's `plugins.bundle.config` seat, keyed by this
 * bundle's package name, so proxy settings and sign-in buttons live on the
 * plugin's own native page instead of a separate web UI.
 *
 * This file is the lazy-CJS bundle the harness client module system serves: it
 * registers a factory, imports React from the shared module table, and talks to
 * the Host half through the same-origin API under `/api/models-proxy`.
 */
window.__ModuleLoader__.load({
  id: 'dsh-plugin-models-proxy',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    /** Locale namespace of this plugin's page copy. */
    const NS = 'oauthModels'
    /** Provider routes, in display order. */
    const PROVIDERS = ['chatgpt']
    /** Browser plugin context and workspace navigation, captured at apply. */
    let clientCtx = null
    let uiWorkspaceService = null
    /** English copy; also the key source. */
    const en = {
      intro: 'Sign in with a ChatGPT Plus account and use its Codex models directly in DSH. '
        + 'Tokens and secrets are stored as DSH credential records, never in configuration.',
      language: 'Plugin page language',
      languageAuto: 'DSH language',
      languageFailed: 'The page language could not be saved',
      networkTitle: 'Network',
      networkHint: 'Route and proxy for ChatGPT requests.',
      connectionTitle: 'Connection',
      connectionHint: 'Last proxy check for this route.',
      connectionUntested: 'Not checked',
      httpProxies: 'HTTP and HTTPS proxies',
      secretsLocal: 'Credentials stay in DSH',
      advancedTitle: 'Advanced settings',
      notSignedIn: 'Not signed in',
      routeInactive: 'Route is not active',
      loading: 'Loading settings…',
      expired: 'Session expired',
      signInAgain: 'Sign in again',
      show: 'Show',
      hide: 'Hide',
      signInHint: 'Open the sign-in page in a browser that can reach it (for example a browser with your proxy), then paste the final callback URL below. The Host exchanges the code through the configured proxy.',
      globalProxyTitle: 'Global DSH HTTP proxy',
      globalProxyHint: 'When enabled, this proxy routes compatible outbound HTTP traffic for the entire DSH process. Loopback stays direct. A missing or broken selected proxy fails requests and never falls back to direct access.',
      globalProxyEnabled: 'Proxy all compatible DSH HTTP traffic',
      proxyGlobal: 'Shared proxy (plugin settings)',
      proxyGlobalStoredHint: 'The shared proxy password is set in the "Shared HTTP proxy" section.',
      clientIdMissingHint: 'Set the OAuth client ID in Settings to start sign-in.',
      autoRefreshFailed: 'Automatic token refresh failed',
      proxyUrlMissing: 'This route is selected but has no proxy URL; model calls will fail instead of connecting around the proxy.',
      copy: 'Copy link',
      copied: 'Link copied',
      copyFailed: 'Could not copy — select the link field instead.',
      signedIn: 'Signed in',
      expires: 'expires',
      refreshToken: 'Refresh token',
      signIn: 'Sign in',
      signOut: 'Sign out',
      openSignIn: 'Open sign-in page',
      waiting: 'Waiting for the browser callback…',
      pasteCallback: 'Paste the final callback URL here',
      complete: 'Complete sign-in',
      cancel: 'Cancel',
      settings: 'Settings',
      enabled: 'Use this provider',
      enabledHint: 'When off, the route is withdrawn from the DSH model list.',
      clientId: 'OAuth client ID',
      clientIdHint: 'The public client id of the OAuth application the sign-in uses.',
      redirectUri: 'Redirect URI',
      redirectUriHint: 'This exact address must be allowed by the OAuth client.',
      apiBaseUrl: 'API base URL',
      models: 'Models',
      modelsHint: 'Comma or newline separated model ids advertised in the DSH model selector.',
      advertised: 'Advertised in DSH',
      proxyMode: 'Outbound route',
      proxyEnvironment: 'Current global DSH route',
      proxyDirect: 'Direct connection',
      proxyCustom: 'Custom HTTP proxy',
      proxyUrl: 'Proxy URL',
      proxyUsername: 'Proxy username',
      proxyPassword: 'Proxy password',
      proxyPasswordHint: 'Stored as a credential record and applied to every custom proxy that names a username. Save it before testing a connection.',
      proxyPasswordSet: 'A proxy password is stored. Leave empty to keep it.',
      proxyPasswordClear: 'Clear the stored password',
      callbackPort: 'Loopback callback port',
      callbackPortHint: 'The local port the sign-in callback listens on; it must match the redirect URI above.',
      testProxy: 'Test connection',
      testing: 'Testing…',
      proxyOk: 'Connection works',
      proxyFailed: 'Connection failed',
      latency: 'latency',
      save: 'Save',
      saving: 'Saving…',
      discard: 'Discard changes',
      saved: 'Settings saved.',
      failed: 'The change was refused',
      startFailed: 'Sign-in could not start',
      completeFailed: 'The callback could not be completed',
      signOutFailed: 'Sign-out failed',
      refreshFailed: 'Token refresh failed',
      refreshOk: 'Token refreshed.',
      signOutOk: 'Signed out.',
      loadFailed: 'Could not read the plugin state',
      retry: 'Retry',
      chatgptName: 'ChatGPT',
      limitsTitle: 'ChatGPT limits',
      limitsHint: 'Read from the provider response when a subscription limit is reached. DSH cannot ask ChatGPT for the remaining plan quota ahead of time.',
      limitsNone: 'No subscription limit has been reached in this DSH process yet.',
      limitsActive: 'The subscription limit is exhausted until the reset.',
      limitsPlan: 'Plan',
      limitsWindow: 'Window',
      limitsReset: 'Resets',
      limitsRemaining: 'remaining',
      quotaFiveHour: '5-hour limit',
      quotaWeekly: 'Weekly limit',
      quotaWindow: 'Limit window',
      quotaReset: 'Resets in',
      quotaNoData: 'Quota data arrives with the next model response.',
      autoResume: 'Continue the chat automatically after the limit resets',
      autoResumeHint: 'After the reset time plus a random 5–15 s delay, the plugin sends the instruction below into the same chat. Only the chat that hit the limit is continued.',
      autoResumePrompt: 'Instruction to send',
      pendingTitle: 'Scheduled continuations',
      pendingEmpty: 'Nothing is scheduled.',
      pendingAt: 'at',
      openChat: 'Open chat',
      activeSession: 'current chat',
      viaSubagentSession: 'via subagent',
      cancelPending: 'Cancel all',
      lastResumeOk: 'The last automatic continuation was accepted',
      lastResumeFailed: 'The last automatic continuation failed',
    }

    /** Russian copy. */
    const ru = {
      intro: 'Войдите через аккаунт ChatGPT Plus и используйте модели Codex прямо в DSH. '
        + 'Токены и секреты хранятся в записях учётных данных DSH, а не в конфигурации.',
      language: 'Язык страницы плагина',
      languageAuto: 'Как в DSH',
      languageFailed: 'Не удалось сохранить язык страницы',
      networkTitle: 'Сеть',
      networkHint: 'Маршрут и прокси для запросов ChatGPT.',
      connectionTitle: 'Подключение',
      connectionHint: 'Последняя проверка прокси для этого маршрута.',
      connectionUntested: 'Не проверено',
      httpProxies: 'Поддерживаются HTTP(S)-прокси',
      secretsLocal: 'Учётные данные хранятся в DSH',
      advancedTitle: 'Дополнительные настройки',
      notSignedIn: 'Вход не выполнен',
      routeInactive: 'Маршрут неактивен',
      loading: 'Загрузка настроек…',
      expired: 'Сессия истекла',
      signInAgain: 'Войдите заново',
      show: 'Показать',
      hide: 'Скрыть',
      signInHint: 'Откройте страницу входа в браузере, у которого есть к ней доступ (например, в браузере с вашим прокси), затем вставьте итоговый callback URL ниже. Обмен кода на токен Host выполняет сам через настроенный прокси.',
      globalProxyTitle: 'Глобальный HTTP-прокси DSH',
      globalProxyHint: 'Когда включён, проксирует совместимый исходящий HTTP-трафик всего процесса DSH. Loopback остаётся прямым. Пустой или сломанный выбранный прокси ломает запросы без отката на прямое соединение.',
      globalProxyEnabled: 'Проксировать весь совместимый HTTP-трафик DSH',
      proxyGlobal: 'Общий прокси (из настроек плагина)',
      proxyGlobalStoredHint: 'Пароль общего прокси задаётся в разделе «Общий HTTP-прокси».',
      clientIdMissingHint: 'Укажите OAuth client ID в настройках, чтобы начать вход.',
      autoRefreshFailed: 'Автоматическое обновление токена не удалось',
      proxyUrlMissing: 'Маршрут выбран, но URL прокси пуст: запросы к моделям будут завершаться ошибкой, а не обходить прокси.',
      copy: 'Скопировать ссылку',
      copied: 'Ссылка скопирована',
      copyFailed: 'Не удалось скопировать — выделите ссылку в поле вручную.',
      signedIn: 'Вход выполнен',
      expires: 'истекает',
      refreshToken: 'Обновить токен',
      signIn: 'Войти',
      signOut: 'Выйти',
      openSignIn: 'Открыть страницу входа',
      waiting: 'Ожидание ответа браузера…',
      pasteCallback: 'Вставьте итоговый callback URL',
      complete: 'Завершить вход',
      cancel: 'Отмена',
      settings: 'Настройки',
      enabled: 'Использовать провайдера',
      enabledHint: 'Когда выключено, маршрут убирается из списка моделей DSH.',
      clientId: 'OAuth client ID',
      clientIdHint: 'Публичный идентификатор OAuth-приложения, через которое выполняется вход.',
      redirectUri: 'Redirect URI',
      redirectUriHint: 'Этот адрес должен быть разрешён в OAuth-клиенте.',
      apiBaseUrl: 'Базовый URL API',
      models: 'Модели',
      modelsHint: 'Идентификаторы моделей через запятую или с новой строки; показываются в выборе моделей DSH.',
      advertised: 'Объявлено в DSH',
      projectId: 'Идентификатор проекта Google Cloud',
      proxyMode: 'Исходящий маршрут',
      proxyEnvironment: 'Текущий глобальный маршрут DSH',
      proxyDirect: 'Прямое подключение',
      proxyCustom: 'Свой HTTP-прокси',
      proxyUrl: 'URL прокси',
      proxyUsername: 'Логин прокси',
      proxyPassword: 'Пароль прокси',
      proxyPasswordHint: 'Хранится как запись учётных данных и применяется ко всем своим прокси с логином. Сохраните пароль перед проверкой соединения.',
      proxyPasswordSet: 'Пароль прокси сохранён. Оставьте пустым, чтобы не менять.',
      proxyPasswordClear: 'Удалить сохранённый пароль',
      callbackPort: 'Порт локального callback',
      callbackPortHint: 'Локальный порт, на котором слушается вход; должен совпадать с redirect URI выше.',
      testProxy: 'Проверить соединение',
      testing: 'Проверка…',
      proxyOk: 'Соединение работает',
      proxyFailed: 'Соединение не удалось',
      latency: 'задержка',
      save: 'Сохранить',
      saving: 'Сохранение…',
      discard: 'Отменить изменения',
      saved: 'Настройки сохранены.',
      failed: 'Изменение отклонено',
      startFailed: 'Не удалось начать вход',
      completeFailed: 'Не удалось завершить вход',
      signOutFailed: 'Не удалось выйти',
      refreshFailed: 'Не удалось обновить токен',
      refreshOk: 'Токен обновлён.',
      signOutOk: 'Выполнен выход.',
      loadFailed: 'Не удалось прочитать состояние плагина',
      retry: 'Повторить',
      chatgptName: 'ChatGPT',
      limitsTitle: 'Лимиты ChatGPT',
      limitsHint: 'Берутся из ответа провайдера, когда лимит подписки исчерпан. DSH не может заранее узнать остаток квоты плана у ChatGPT.',
      limitsNone: 'В этом процессе DSH лимит подписки ещё не достигался.',
      limitsActive: 'Лимит подписки исчерпан до времени сброса.',
      limitsPlan: 'План',
      limitsWindow: 'Окно',
      limitsReset: 'Сброс',
      limitsRemaining: 'осталось',
      quotaFiveHour: '5-часовой лимит',
      quotaWeekly: 'Недельный лимит',
      quotaWindow: 'Окно лимита',
      quotaReset: 'Сброс через',
      quotaNoData: 'Данные о квоте появятся после следующего ответа модели.',
      autoResume: 'Продолжать чат автоматически после сброса лимита',
      autoResumeHint: 'Через время сброса плюс случайные 5–15 секунд плагин отправит инструкцию ниже в тот же чат. Продолжается только чат, который упёрся в лимит.',
      autoResumePrompt: 'Что отправить',
      pendingTitle: 'Запланированные продолжения',
      pendingEmpty: 'Ничего не запланировано.',
      pendingAt: 'в',
      openChat: 'Открыть чат',
      activeSession: 'текущий чат',
      viaSubagentSession: 'через сабагент',
      cancelPending: 'Отменить все',
      lastResumeOk: 'Последнее автопродолжение принято',
      lastResumeFailed: 'Последнее автопродолжение не удалось',
    }

    /** Stylesheet for the page; colours inherit the harness theme. */
    const CSS = `
.om-page { display: flex; flex-direction: column; gap: 18px; max-width: 980px; padding: 4px 0 28px;
  color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 1.5; }

.om-head { display: flex; align-items: flex-start; gap: 14px; }
.om-logo { flex: none; width: 46px; height: 46px; border-radius: 13px; display: grid; place-items: center;
  background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1);
  color: var(--dsw-alias-link); }
.om-head-text { display: flex; flex-direction: column; gap: 3px; min-width: 0; flex: 1; }
.om-title { margin: 0; font-size: 18px; font-weight: 650; letter-spacing: -0.01em; }
.om-intro { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 12.5px; max-width: 72ch; }
.om-head-tools { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; }

.om-stack { display: flex; flex-direction: column; gap: 18px; }
.om-panel { border: 1px solid var(--dsw-alias-border-l1); border-radius: 14px;
  background: var(--dsw-alias-bg-layer-1); padding: 18px; display: flex; flex-direction: column; gap: 14px; }
.om-panel-head { display: flex; align-items: flex-start; gap: 12px; }
.om-panel-head-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.om-panel-icon { flex: none; width: 34px; height: 34px; border-radius: 10px; display: grid; place-items: center;
  background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-link); }
.om-card-title { margin: 0; font-size: 15px; font-weight: 650; }
.om-panel-sub { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 12px; }

.om-account { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.om-account-meta { color: var(--dsw-alias-label-secondary); font-size: 12px; }
.om-pill { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1);
  color: var(--dsw-alias-label-secondary); font-size: 12px; font-weight: 550; }
.om-pill-ok { color: var(--dsw-alias-state-success-primary); }
.om-pill-warn { color: var(--dsw-alias-state-warn-primary); }
.om-pill-error { color: var(--dsw-alias-state-error-primary); }
.om-dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%;
  background: var(--dsw-alias-state-idle-primary); }
.om-dot-ok { background: var(--dsw-alias-state-success-primary); }
.om-dot-warn { background: var(--dsw-alias-state-warn-primary); }
.om-status { display: inline-flex; align-items: center; color: var(--dsw-alias-label-secondary); }
.om-status-ok { color: var(--dsw-alias-state-success-primary); }
.om-status-warn { color: var(--dsw-alias-state-warn-primary); }
.om-spacer { flex: 1; }

.om-cols { display: grid; gap: 18px; grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr); }
@media (max-width: 780px) { .om-cols { grid-template-columns: minmax(0, 1fr); } }

.om-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.om-row > .om-input { flex: 1 1 220px; width: auto; min-width: 0; }
.om-grid { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); }
.om-field { display: flex; flex-direction: column; gap: 6px; }
.om-label { font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-secondary); }
.om-hint { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.om-value { margin: 2px 0 0; }

.om-input, .om-select, .om-textarea { font: inherit; color: inherit; background: var(--dsw-alias-bg-base);
  border: 1px solid var(--dsw-alias-border-l2); border-radius: 10px; padding: 8px 11px; width: 100%;
  box-sizing: border-box; }
.om-input:hover, .om-select:hover, .om-textarea:hover { border-color: var(--dsw-alias-border-l3); }
.om-input:focus, .om-select:focus, .om-textarea:focus { outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: -1px; border-color: transparent; }
.om-textarea { resize: vertical; min-height: 64px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }

.om-btn { appearance: none; display: inline-flex; align-items: center; justify-content: center;
  border: 1px solid var(--dsw-alias-border-l2); border-radius: 10px; background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary); font: inherit; font-weight: 550; padding: 7px 14px;
  cursor: pointer; text-decoration: none; }
.om-btn:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover);
  border-color: var(--dsw-alias-border-l3); }
.om-btn:disabled { opacity: .55; cursor: default; }
.om-btn-primary { color: var(--dsw-alias-link); font-weight: 600;
  border-color: color-mix(in srgb, var(--dsw-alias-link) 35%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-link) 10%, var(--dsw-alias-bg-layer-2)); }
.om-btn-primary:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--dsw-alias-link) 45%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-link) 15%, var(--dsw-alias-bg-layer-2)); }
.om-btn-danger { color: var(--dsw-alias-label-primary); }
.om-btn-danger:hover:not(:disabled) { color: var(--dsw-alias-state-error-primary);
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 40%, transparent); }
.om-btn-sm { padding: 4px 10px; font-size: 12px; }
.om-actions-row { display: flex; flex-wrap: wrap; gap: 8px; }

.om-switch-row { display: inline-flex; align-items: center; gap: 9px; color: var(--dsw-alias-label-secondary);
  font-size: 12px; }
.om-switch { position: relative; width: 38px; height: 22px; flex: none; display: inline-block; }
.om-switch input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
.om-switch-track { position: absolute; inset: 0; border-radius: 999px; background: var(--dsw-alias-border-l3);
  transition: background .15s ease; pointer-events: none; }
.om-switch-track::after { content: ''; position: absolute; top: 2px; left: 2px; width: 18px; height: 18px;
  border-radius: 50%; background: var(--dsw-alias-label-on-color); transition: transform .15s ease; }
.om-switch input:checked + .om-switch-track { background: var(--dsw-alias-link); }
.om-switch input:checked + .om-switch-track::after { transform: translateX(16px); }
.om-switch input:focus-visible + .om-switch-track { outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px; }
.om-switch input:disabled { cursor: default; }

.om-tiles { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); }
.om-tile { background: var(--dsw-alias-bg-layer-2); border-radius: 12px; padding: 13px 15px;
  display: flex; flex-direction: column; gap: 3px; }
.om-tile-label { font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
.om-tile-value { font-size: 19px; font-weight: 650; letter-spacing: -0.01em; }

.om-quotas { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); }
.om-quota { background: var(--dsw-alias-bg-layer-2); border-radius: 12px; padding: 14px 16px;
  display: flex; flex-direction: column; gap: 10px; }
.om-quota-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
.om-quota-label { font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-secondary); }
.om-quota-percent { font-size: 24px; font-weight: 650; letter-spacing: -0.02em; }
.om-quota-ok .om-quota-percent { color: var(--dsw-alias-state-success-primary); }
.om-quota-warn .om-quota-percent { color: var(--dsw-alias-state-warn-primary); }
.om-quota-danger .om-quota-percent { color: var(--dsw-alias-state-error-primary); }
.om-quota-bar { height: 5px; border-radius: 999px; overflow: hidden; background: var(--dsw-alias-border-l1); }
.om-quota-fill { display: block; height: 100%; border-radius: 999px; }
.om-quota-ok .om-quota-fill { background: var(--dsw-alias-state-success-primary); }
.om-quota-warn .om-quota-fill { background: var(--dsw-alias-state-warn-primary); }
.om-quota-danger .om-quota-fill { background: var(--dsw-alias-state-error-primary); }
.om-quota-meta { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap;
  font-size: 12px; color: var(--dsw-alias-label-secondary); }
.om-quota-reset-value { font-variant-numeric: tabular-nums; font-weight: 600;
  color: var(--dsw-alias-label-primary); }
.om-quota-reset-time { margin-left: auto; }

.om-banner { display: flex; align-items: flex-start; gap: 10px; padding: 12px 14px; border-radius: 12px;
  background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); }
.om-banner-icon { flex: none; width: 20px; height: 20px; display: grid; place-items: center;
  color: var(--dsw-alias-state-warn-primary); }
.om-banner-text { display: flex; flex-direction: column; gap: 2px; }
.om-banner-title { font-weight: 600; }
.om-banner-sub { color: var(--dsw-alias-label-secondary); font-size: 12px; }

.om-check { display: flex; align-items: center; gap: 7px; }
.om-check input { width: auto; }
.om-checks { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.om-check-item { display: flex; align-items: flex-start; gap: 8px; color: var(--dsw-alias-label-secondary);
  font-size: 12.5px; }
.om-check-mark { color: var(--dsw-alias-brand-primary); font-weight: 700; }

.om-notice { margin: 0; padding: 10px 12px; border-radius: 12px; background: var(--dsw-alias-bg-layer-2); }
.om-notice > p { margin: 0; }
.om-signin { display: flex; flex-direction: column; gap: 10px; }
.om-signin-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.om-redirect { margin-top: 2px; }
.om-callback { margin-top: 2px; }
.om-error { color: var(--dsw-alias-state-error-primary); }
.om-success { color: var(--dsw-alias-state-success-primary); }
.om-url { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
.om-code { display: inline-block; max-width: 100%; overflow-wrap: anywhere; vertical-align: top;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px;
  background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px; padding: 5px 8px; }
.om-link { color: var(--dsw-alias-brand-primary); }
.om-actions { position: sticky; bottom: 0; display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  padding: 12px 0; background: linear-gradient(to top, var(--dsw-alias-bg-base) 70%, transparent); }

.om-adv { border: 1px solid var(--dsw-alias-border-l1); border-radius: 14px; background: var(--dsw-alias-bg-layer-1);
  overflow: hidden; }
.om-adv > summary { cursor: pointer; padding: 15px 18px; font-weight: 600; list-style: none; display: flex;
  align-items: center; gap: 8px; }
.om-adv > summary::-webkit-details-marker { display: none; }
.om-adv > summary::after { content: '›'; margin-left: auto; color: var(--dsw-alias-label-secondary);
  transition: transform .15s ease; }
.om-adv[open] > summary::after { transform: rotate(90deg); }
.om-adv[open] > summary { border-bottom: 1px solid var(--dsw-alias-border-l1); }
.om-adv-body { padding: 18px; display: flex; flex-direction: column; gap: 14px; }

.om-lang-box { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; }
.om-lang-label { color: var(--dsw-alias-label-secondary); font-size: 12px; }
.om-lang-select { width: auto; min-width: 150px; }
.om-lang-error { margin: 0; font-size: 12px; }
.om-test { margin: 0; font-size: 12px; }
.om-session-id { font-size: 11px; opacity: .7; word-break: break-all; }
`

    /** The current UI language, used only when the locale service is missing. */
    function fallbackLanguage() {
      const lang = document.documentElement.lang || navigator.language || 'en'
      return String(lang).toLowerCase().startsWith('ru') ? 'ru' : 'en'
    }

    /**
     * Build a translator. `auto` follows the harness locale service, while an
     * explicit `ru` or `en` pins this page's copy to that language.
     */
    function makeT(props, lang = 'auto') {
      const dict = lang === 'ru' ? ru : lang === 'en' ? en : fallbackLanguage() === 'ru' ? ru : en
      return (key) => {
        if (lang === 'auto') {
          const translated = props?.t?.(key)
          if (typeof translated === 'string' && translated !== '' && translated !== key) return translated
        }
        return dict[key] ?? en[key] ?? key
      }
    }

    /** Join the API path onto the page's own origin. */
    function apiUrl(path) {
      return new URL('api/models-proxy/' + path, document.baseURI).toString()
    }

    /** One JSON call to the Host half. */
    async function request(path, init) {
      const body = init?.body
      const response = await fetch(apiUrl(path), {
        method: init?.method ?? 'GET',
        cache: 'no-store',
        credentials: 'same-origin',
        ...init,
        headers: {
          accept: 'application/json',
          ...body === undefined ? {} : { 'content-type': 'application/json' },
          ...init?.headers,
        },
      })
      const text = await response.text()
      let data
      try {
        data = text === '' ? null : JSON.parse(text)
      } catch {
        data = null
      }
      if (!response.ok) {
        const failure = new Error(data?.error?.message ?? `HTTP ${response.status}`)
        if (data?.error?.code !== undefined) failure.code = data.error.code
        throw failure
      }
      return data
    }

    /** Editable draft built from one Host state answer. */
    function draftFromState(data) {
      const providers = {}
      for (const provider of PROVIDERS) {
        const entry = data?.providers?.[provider] ?? {}
        providers[provider] = {
          enabled: entry.enabled !== false,
          clientId: entry.clientId ?? '',
          apiBaseUrl: entry.apiBaseUrl ?? '',
          models: Array.isArray(entry.models) ? entry.models.join(', ') : '',
          projectId: entry.projectId ?? '',
          proxyMode: entry.proxyMode ?? 'environment',
          proxyUrl: entry.proxyUrl ?? '',
          proxyUsername: entry.proxyUsername ?? '',
          callbackPort: String(entry.callbackPort ?? ''),
        }
      }
      return {
        providers,
        global: {
          enabled: data?.global?.enabled === true,
          proxyUrl: data?.global?.proxyUrl ?? '',
          proxyUsername: data?.global?.proxyUsername ?? '',
        },
        autoResume: {
          enabled: data?.limits?.settings?.enabled === true,
          prompt: data?.limits?.settings?.prompt ?? '',
        },
        secrets: {
          globalProxyPassword: '',
          chatgptProxyPassword: '',
        },
        clear: {
          globalProxyPassword: false,
          chatgptProxyPassword: false,
        },
      }
    }

    /** Comparable form of a model-id text field. */
    function normalizeModels(value) {
      return String(value ?? '')
        .split(/[\n,]/)
        .map(entry => entry.trim())
        .filter(entry => entry !== '')
        .join(',')
    }

    /** Only the fields whose draft value differs from the saved one, plus typed secrets. */
    function settingsPayload(draft, data) {
      const providers = {}
      for (const provider of PROVIDERS) {
        const entry = draft.providers[provider]
        const saved = data?.providers?.[provider] ?? {}
        const changed = {}
        if (entry.enabled !== (saved.enabled !== false)) changed.enabled = entry.enabled
        if (entry.apiBaseUrl !== (saved.apiBaseUrl ?? '')) changed.apiBaseUrl = entry.apiBaseUrl
        if (normalizeModels(entry.models) !== normalizeModels((saved.models ?? []).join(','))) changed.models = entry.models
        if (entry.clientId !== (saved.clientId ?? '')) changed.clientId = entry.clientId
        if (entry.projectId !== (saved.projectId ?? '')) changed.projectId = entry.projectId
        if (entry.proxyMode !== (saved.proxyMode ?? 'environment')) changed.proxyMode = entry.proxyMode
        if (entry.proxyUrl !== (saved.proxyUrl ?? '')) changed.proxyUrl = entry.proxyUrl
        if (entry.proxyUsername !== (saved.proxyUsername ?? '')) changed.proxyUsername = entry.proxyUsername
        if (Number(entry.callbackPort) !== Number(saved.callbackPort)) changed.callbackPort = Number(entry.callbackPort)
        if (Object.keys(changed).length > 0) providers[provider] = changed
      }
      const secrets = {}
      for (const name of ['globalProxyPassword', 'chatgptProxyPassword']) {
        if (draft.clear[name]) secrets[name] = null
        else if (draft.secrets[name] !== '') secrets[name] = draft.secrets[name]
      }
      const global = {}
      if (draft.global.enabled !== (data?.global?.enabled === true)) global.enabled = draft.global.enabled
      if (draft.global.proxyUrl !== (data?.global?.proxyUrl ?? '')) global.proxyUrl = draft.global.proxyUrl
      if (draft.global.proxyUsername !== (data?.global?.proxyUsername ?? '')) global.proxyUsername = draft.global.proxyUsername
      const savedLimits = data?.limits?.settings ?? {}
      const autoResume = {}
      if (draft.autoResume.enabled !== (savedLimits.enabled === true)) autoResume.enabled = draft.autoResume.enabled
      if (draft.autoResume.prompt !== (savedLimits.prompt ?? '')) autoResume.prompt = draft.autoResume.prompt
      return {
        providers,
        secrets,
        ...Object.keys(global).length === 0 ? {} : { global },
        ...Object.keys(autoResume).length === 0 ? {} : { autoResume },
      }
    }

    /** Secret name holding one provider's custom proxy password. */
    function proxyPasswordName(provider) {
      return `${provider}ProxyPassword`
    }

    /** Copy text to the clipboard, with a selection fallback for restricted contexts. */
    async function copyText(text) {
      try {
        if (navigator.clipboard?.writeText !== undefined) {
          await navigator.clipboard.writeText(text)
          return true
        }
      } catch {
        // Fall through to the legacy path.
      }
      try {
        const area = document.createElement('textarea')
        area.value = text
        area.setAttribute('readonly', '')
        area.style.position = 'fixed'
        area.style.opacity = '0'
        document.body.appendChild(area)
        area.select()
        const copied = document.execCommand('copy')
        area.remove()
        return copied
      } catch {
        return false
      }
    }

    /** Format one expiry time in the page's language. */
    function formatTime(ms) {
      try {
        return new Date(ms).toLocaleString()
      } catch {
        return String(ms)
      }
    }

    /** Clock-style countdown such as `03:24:00`. */
    function formatClock(ms) {
      const total = Math.max(0, Math.round(Number(ms) / 1000))
      const hours = Math.floor(total / 3600)
      const minutes = Math.floor((total % 3600) / 60)
      const seconds = total % 60
      return [hours, minutes, seconds].map(part => String(part).padStart(2, '0')).join(':')
    }

    /** Countdown such as `4h 21m` or `12s`. */
    function formatCountdown(ms) {
      const total = Math.max(0, Math.round(Number(ms) / 1000))
      const hours = Math.floor(total / 3600)
      const minutes = Math.floor((total % 3600) / 60)
      const seconds = total % 60
      if (hours > 0) return `${hours}h ${minutes}m`
      if (minutes > 0) return `${minutes}m ${seconds}s`
      return `${seconds}s`
    }

    /** One labelled text input. */
    function TextField(props) {
      const id = React.useId()
      return h('div', { className: 'om-field' },
        h('label', { className: 'om-label', htmlFor: id }, props.label),
        h('input', {
          id,
          className: 'om-input',
          type: props.type ?? 'text',
          value: props.value,
          placeholder: props.placeholder ?? '',
          disabled: props.disabled === true,
          autoComplete: 'off',
          spellCheck: false,
          onChange: event => props.onChange(event.target.value),
        }),
        props.hint === undefined ? null : h('p', { className: 'om-hint' }, props.hint))
    }

    /** One multiline input. */
    function TextAreaField(props) {
      const id = React.useId()
      return h('div', { className: 'om-field' },
        h('label', { className: 'om-label', htmlFor: id }, props.label),
        h('textarea', {
          id,
          className: 'om-textarea',
          value: props.value,
          disabled: props.disabled === true,
          spellCheck: false,
          rows: 2,
          onChange: event => props.onChange(event.target.value),
        }),
        props.hint === undefined ? null : h('p', { className: 'om-hint' }, props.hint))
    }

    /** One select input. */
    function SelectField(props) {
      const id = React.useId()
      return h('div', { className: 'om-field' },
        h('label', { className: 'om-label', htmlFor: id }, props.label),
        h('select', {
          id,
          className: 'om-select',
          value: props.value,
          disabled: props.disabled === true,
          onChange: event => props.onChange(event.target.value),
        }, props.options.map(option => h('option', { key: option.value, value: option.value }, option.label))),
        props.hint === undefined ? null : h('p', { className: 'om-hint' }, props.hint))
    }

    /** One stored-secret editor: a blank field keeps whatever is stored. */
    function SecretField(props) {
      const id = React.useId()
      const [revealed, setRevealed] = React.useState(false)
      return h('div', { className: 'om-field' },
        h('label', { className: 'om-label', htmlFor: id }, props.label),
        h('div', { className: 'om-row om-secret' },
          h('input', {
            id,
            className: 'om-input',
            type: revealed ? 'text' : 'password',
            value: props.value,
            placeholder: props.stored ? '••••••••' : '',
            disabled: props.disabled === true || props.clear === true,
            autoComplete: 'new-password',
            onChange: event => props.onChange(event.target.value),
          }),
          h('button', {
            type: 'button',
            className: 'om-btn om-btn-sm',
            disabled: props.disabled === true,
            onClick: () => setRevealed(current => !current),
          }, revealed ? props.hideLabel : props.showLabel)),
        props.hint === undefined ? null : h('p', { className: 'om-hint' }, props.hint),
        props.stored
          ? h('label', { className: 'om-check' },
            h('input', {
              type: 'checkbox',
              checked: props.clear === true,
              disabled: props.disabled === true,
              onChange: event => props.onClear(event.target.checked),
            }),
            props.clearLabel)
          : null)
    }

    /** One stroked icon used by section headings. */
    function SvgIcon(...children) {
      return h('svg', {
        width: 18,
        height: 18,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.7,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
      }, ...children)
    }

    function ChatIcon() {
      return SvgIcon(
        h('path', { d: 'M21 11.5a8.5 8.5 0 0 1-8.5 8.5H5l-2 2v-5.5A8.5 8.5 0 1 1 21 11.5Z' }),
        h('path', { d: 'M8 10h8M8 14h5' }))
    }

    function GlobeIcon() {
      return SvgIcon(
        h('circle', { cx: 12, cy: 12, r: 9 }),
        h('path', { d: 'M3 12h18' }),
        h('path', { d: 'M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3Z' }))
    }

    function LinkIcon() {
      return SvgIcon(
        h('path', { d: 'M10.5 13.5a4 4 0 0 0 5.7 0l2-2a4 4 0 0 0-5.7-5.7l-1 1' }),
        h('path', { d: 'M13.5 10.5a4 4 0 0 0-5.7 0l-2 2a4 4 0 0 0 5.7 5.7l1-1' }))
    }

    function ClockIcon() {
      return SvgIcon(h('circle', { cx: 12, cy: 12, r: 9 }), h('path', { d: 'M12 7v5l3 2' }))
    }

    function PauseIcon() {
      return SvgIcon(
        h('rect', { x: 8.5, y: 7, width: 2.4, height: 10, rx: 1.2, fill: 'currentColor', stroke: 'none' }),
        h('rect', { x: 13.1, y: 7, width: 2.4, height: 10, rx: 1.2, fill: 'currentColor', stroke: 'none' }))
    }

    /** One provider card: account status, actions, network route, and limits. */
    function ProviderCard(props) {
      const { provider, draft, entry, auth, t, busy, callbackUrl, proxyResult, disabled, error, copyState } = props
      const update = (field, value) => props.onChange(field, value)
      const signedIn = auth?.signedIn === true
      const expired = signedIn && auth.expired === true
      const pending = auth?.pending ?? null
      const working = busy !== null
      const needsClientId = entry.clientId.trim() === ''
      const detailsRef = React.useRef(null)
      const modeLabel = {
        global: t('proxyGlobal'),
        environment: t('proxyEnvironment'),
        direct: t('proxyDirect'),
        custom: t('proxyCustom'),
      }[entry.proxyMode] ?? entry.proxyMode
      const proxyPill = proxyResult === undefined || proxyResult === null
        ? { className: 'om-pill', label: t('connectionUntested') }
        : proxyResult.ok
          ? { className: 'om-pill om-pill-ok', label: t('proxyOk') }
          : { className: 'om-pill om-pill-error', label: t('proxyFailed') }
      const checkItem = label => h('li', { className: 'om-check-item' },
        h('span', { className: 'om-check-mark', 'aria-hidden': true }, '✓'),
        h('span', null, label))
      return h('div', { className: 'om-stack' },
        h('section', { className: 'om-panel' },
          h('div', { className: 'om-account' },
            h('span', { className: expired ? 'om-pill om-pill-warn' : signedIn ? 'om-pill om-pill-ok' : 'om-pill' },
              h('span', {
                className: expired ? 'om-dot om-dot-warn' : signedIn ? 'om-dot om-dot-ok' : 'om-dot',
                'aria-hidden': true,
              }),
              signedIn ? (expired ? t('expired') : t('signedIn')) : t('notSignedIn')),
            auth.email ? h('span', { className: 'om-account-meta' }, auth.email) : null,
            auth.expiresAt
              ? h('span', { className: 'om-account-meta' }, `${t('expires')} ${formatTime(auth.expiresAt)}`)
              : null,
            auth.active === false ? h('span', { className: 'om-pill om-pill-warn' }, t('routeInactive')) : null,
            h('span', { className: 'om-spacer' }),
            h('label', { className: 'om-switch-row' },
              t('enabled'),
              h('span', { className: 'om-switch' },
                h('input', {
                  type: 'checkbox',
                  checked: entry.enabled,
                  disabled,
                  onChange: event => update('enabled', event.target.checked),
                }),
                h('span', { className: 'om-switch-track', 'aria-hidden': true })))),
          entry.enabled ? null : h('p', { className: 'om-hint' }, t('enabledHint')),
          error ? h('p', { className: 'om-notice om-error', role: 'alert' }, error) : null,
          auth?.refreshError
            ? h('p', { className: 'om-hint om-status-warn' }, `${t('autoRefreshFailed')}: ${auth.refreshError}`)
            : null,
          auth?.notice ? h('p', { className: 'om-hint om-status-warn' }, auth.notice) : null,
          (entry.proxyMode === 'custom' || entry.proxyMode === 'global') && entry.proxyUrl.trim() === ''
            ? h('p', { className: 'om-hint om-status-warn' }, t('proxyUrlMissing'))
            : null,
          h('div', { className: 'om-actions-row' },
            h('button', {
              type: 'button',
              className: 'om-btn om-btn-primary',
              disabled: working || disabled || pending !== null,
              onClick: () => {
                if (needsClientId) {
                  // Reveal the field that blocks sign-in instead of doing nothing.
                  if (detailsRef.current !== null) detailsRef.current.open = true
                  return
                }
                props.onSignIn(provider)
              },
            }, expired ? t('signInAgain') : t('signIn')),
            h('button', {
              type: 'button',
              className: 'om-btn',
              disabled: working || disabled || !signedIn || auth?.hasRefreshToken === false,
              onClick: () => props.onRefresh(provider),
            }, t('refreshToken')),
            h('button', {
              type: 'button',
              className: 'om-btn om-btn-danger',
              disabled: working || disabled || !signedIn,
              onClick: () => props.onSignOut(provider),
            }, t('signOut'))),
          needsClientId ? h('p', { className: 'om-hint om-status-warn' }, t('clientIdMissingHint')) : null,
          pending === null ? null : h('div', { className: 'om-notice om-signin' },
            h('div', { className: 'om-row om-signin-head' },
              h('span', null, t('waiting')),
              h('span', { className: 'om-spacer' }),
              h('button', {
                type: 'button',
                className: 'om-btn om-btn-sm',
                disabled: working,
                onClick: () => props.onCancelSignIn(provider),
              }, t('cancel'))),
            pending.authUrl
              ? h('div', { className: 'om-signin-actions' },
                h('a', {
                  className: 'om-btn om-btn-sm',
                  href: pending.authUrl,
                  target: '_blank',
                  rel: 'noreferrer noopener',
                }, t('openSignIn')),
                h('button', {
                  type: 'button',
                  className: 'om-btn om-btn-sm',
                  disabled: working,
                  onClick: () => props.onCopy(provider, pending.authUrl),
                }, copyState === 'copied' ? t('copied') : copyState === 'failed' ? t('copyFailed') : t('copy')))
              : null,
            h('p', { className: 'om-hint' }, t('signInHint')),
            pending.warning ? h('p', { className: 'om-test om-status-warn' }, pending.warning) : null,
            pending.redirectUri
              ? h('p', { className: 'om-hint om-redirect' },
                `${t('redirectUri')}: `, h('span', { className: 'om-code' }, pending.redirectUri))
              : null,
            h('div', { className: 'om-row om-callback' },
              h('input', {
                className: 'om-input',
                type: 'text',
                'aria-label': t('pasteCallback'),
                placeholder: t('pasteCallback'),
                value: callbackUrl ?? '',
                disabled: working,
                autoComplete: 'off',
                spellCheck: false,
                onChange: event => props.onCallbackUrl(event.target.value),
                onKeyDown: (event) => {
                  if (event.key === 'Enter' && (callbackUrl ?? '').trim() !== '') props.onComplete(provider)
                },
              }),
              h('button', {
                type: 'button',
                className: 'om-btn',
                disabled: working || (callbackUrl ?? '').trim() === '',
                onClick: () => props.onComplete(provider),
              }, t('complete'))))),
        h('div', { className: 'om-cols' },
          h('section', { className: 'om-panel' },
            h('div', { className: 'om-panel-head' },
              h('span', { className: 'om-panel-icon', 'aria-hidden': true }, GlobeIcon()),
              h('div', { className: 'om-panel-head-text' },
                h('h3', { className: 'om-card-title' }, t('networkTitle')),
                h('p', { className: 'om-panel-sub' }, t('networkHint')))),
            h(SelectField, {
              label: t('proxyMode'),
              value: entry.proxyMode,
              disabled,
              options: [
                { value: 'global', label: t('proxyGlobal') },
                { value: 'environment', label: t('proxyEnvironment') },
                { value: 'direct', label: t('proxyDirect') },
                { value: 'custom', label: t('proxyCustom') },
              ],
              onChange: value => update('proxyMode', value),
            }),
            entry.proxyMode === 'custom'
              ? h('div', { className: 'om-grid' },
                h(TextField, {
                  label: t('proxyUrl'),
                  value: entry.proxyUrl,
                  placeholder: 'http://127.0.0.1:8080',
                  disabled,
                  onChange: value => update('proxyUrl', value),
                }),
                h(TextField, {
                  label: t('proxyUsername'),
                  value: entry.proxyUsername,
                  disabled,
                  onChange: value => update('proxyUsername', value),
                }))
              : null,
            entry.proxyMode === 'global'
              ? h('p', { className: 'om-hint' }, t('proxyGlobalStoredHint'))
              : null,
            entry.proxyMode === 'custom'
              ? h(SecretField, {
                label: t('proxyPassword'),
                hint: props.proxyPasswordStored ? t('proxyPasswordSet') : t('proxyPasswordHint'),
                value: draft.secrets[proxyPasswordName(provider)],
                stored: props.proxyPasswordStored,
                clear: draft.clear[proxyPasswordName(provider)],
                clearLabel: t('proxyPasswordClear'),
                showLabel: t('show'),
                hideLabel: t('hide'),
                disabled,
                onChange: value => props.onSecret(proxyPasswordName(provider), value),
                onClear: value => props.onSecretClear(proxyPasswordName(provider), value),
              })
              : null,
            h('div', { className: 'om-row' },
              h('button', {
                type: 'button',
                className: 'om-btn',
                disabled: working || disabled,
                onClick: () => props.onTestProxy(provider),
              }, busy === `test:${provider}` ? t('testing') : t('testProxy')),
              proxyResult === undefined || proxyResult === null
                ? null
                : h('span', { className: proxyResult.ok ? 'om-test om-success' : 'om-test om-error' },
                  proxyResult.ok
                    ? `${t('latency')} ${proxyResult.latencyMs} ms · HTTP ${proxyResult.status}`
                    : `${proxyResult.status ? `HTTP ${proxyResult.status}` : proxyResult.route}`
                      + `${proxyResult.error ? `: ${proxyResult.error}` : ''}`))),
          h('aside', { className: 'om-panel' },
            h('div', { className: 'om-panel-head' },
              h('span', { className: 'om-panel-icon', 'aria-hidden': true }, LinkIcon()),
              h('div', { className: 'om-panel-head-text' },
                h('h3', { className: 'om-card-title' }, t('connectionTitle')),
                h('p', { className: 'om-panel-sub' }, t('connectionHint')))),
            h('span', { className: proxyPill.className }, proxyPill.label),
            h('ul', { className: 'om-checks' },
              checkItem(`${t('proxyMode')}: ${modeLabel}`),
              checkItem(t('httpProxies')),
              checkItem(t('secretsLocal'))))),
        h(LimitsSection, {
          limits: props.limits,
          rateLimits: props.rateLimits,
          tick: props.tick,
          draft,
          t,
          disabled,
          busy,
          onAutoResume: props.onAutoResume,
          onCancelAutoResume: props.onCancelAutoResume,
          sessionById: props.sessionById,
          activeSessionId: props.activeSessionId,
          onOpenSession: props.onOpenSession,
        }),
        h('details', { className: 'om-adv', ref: detailsRef },
          h('summary', null, t('advancedTitle')),
          h('div', { className: 'om-adv-body' },
            h('div', { className: 'om-grid' },
              h(TextField, {
                label: t('clientId'),
                hint: t('clientIdHint'),
                value: entry.clientId,
                disabled,
                onChange: value => update('clientId', value),
              }),
              h(TextField, {
                label: t('apiBaseUrl'),
                value: entry.apiBaseUrl,
                disabled,
                onChange: value => update('apiBaseUrl', value),
              }),
              h(TextField, {
                label: t('callbackPort'),
                hint: t('callbackPortHint'),
                type: 'number',
                value: entry.callbackPort,
                disabled,
                onChange: value => update('callbackPort', value),
              })),
            h('div', { className: 'om-field' },
              h('span', { className: 'om-label' }, t('redirectUri')),
              h('span', { className: 'om-code' }, props.redirectUri),
              h('p', { className: 'om-hint' }, t('redirectUriHint'))),
            h(TextAreaField, {
              label: t('models'),
              hint: Array.isArray(auth.advertised) && auth.advertised.length > 0
                ? `${t('modelsHint')} · ${t('advertised')}: ${auth.advertised.join(', ')}`
                : t('modelsHint'),
              value: entry.models,
              disabled,
              onChange: value => update('models', value),
            }))))
    }

    /** Display title of one session row, falling back to the full session id. */
    function sessionTitleOf(byId, sessionId) {
      const row = byId?.[sessionId]
      const title = [row?.displayTitle, row?.title].find(value => typeof value === 'string' && value !== '')
      return title ?? sessionId
    }

    /**
     * The root chat currently shown in the main view: the row retained by the
     * main view, walked up through subagent/side parents (the workspace tree's
     * own derivation). Undefined when no row is retained or rows are unknown.
     */
    function currentMainSessionId(byId) {
      if (byId === undefined || byId === null) return undefined
      let session = Object.values(byId).find(row => (row?.retainedBy?.mainView ?? 0) > 0)
      const seen = new Set()
      while (session !== undefined
        && (session.origin === 'subagent' || session.origin === 'side')
        && session.parentId !== undefined && !seen.has(session.id)) {
        seen.add(session.id)
        const parent = byId[session.parentId]
        if (parent === undefined) break
        session = parent
      }
      return session?.id
    }

    /** Limit facts and the optional automatic continuation. */
    function LimitsSection(props) {
      const { limits, tick, draft, t, disabled, busy } = props
      const limit = limits?.last
      const pending = Array.isArray(limits?.pending) ? limits.pending : []
      const resetAt = limit?.resetsAt === undefined ? undefined : Date.parse(limit.resetsAt)
      const active = resetAt !== undefined && resetAt > tick
      const remaining = resetAt === undefined ? undefined : formatCountdown(resetAt - tick)
      const quota = props.rateLimits ?? null
      const windows = [
        quota?.primary === undefined ? null : { key: 'primary', data: quota.primary },
        quota?.secondary === undefined ? null : { key: 'secondary', data: quota.secondary },
      ].filter(Boolean)
      const quotaLabel = data => data.windowMinutes === 300
        ? t('quotaFiveHour')
        : data.windowMinutes === 10080
          ? t('quotaWeekly')
          : data.windowMinutes === undefined ? t('quotaWindow') : `${data.windowMinutes} min`
      const quotaSeverity = percent => percent <= 10 ? 'danger' : percent <= 50 ? 'warn' : 'ok'
      return h('section', { className: 'om-panel' },
        h('div', { className: 'om-panel-head' },
          h('span', { className: 'om-panel-icon', 'aria-hidden': true }, ClockIcon()),
          h('div', { className: 'om-panel-head-text' },
            h('h3', { className: 'om-card-title' }, t('limitsTitle')),
            h('p', { className: 'om-panel-sub' }, t('limitsHint')))),
        windows.length > 0
          ? h('div', { className: 'om-quotas' },
            windows.map(item => {
              const percent = Math.max(0, Math.min(100, 100 - item.data.usedPercent))
              const severity = quotaSeverity(percent)
              const quotaResetAt = item.data.resetsAt
              return h('div', { key: item.key, className: `om-quota om-quota-${severity}` },
                h('div', { className: 'om-quota-head' },
                  h('span', { className: 'om-quota-label' }, quotaLabel(item.data)),
                  h('span', { className: 'om-quota-percent' }, `${percent}%`)),
                h('div', { className: 'om-quota-bar', 'aria-hidden': true },
                  h('span', { className: 'om-quota-fill', style: { width: `${percent}%` } })),
                h('div', { className: 'om-quota-meta' },
                  h('span', null, t('quotaReset')),
                  h('span', { className: 'om-quota-reset-value' },
                    quotaResetAt === undefined ? '—' : formatClock(quotaResetAt - tick)),
                  quotaResetAt === undefined
                    ? null
                    : h('span', { className: 'om-quota-reset-time' }, formatTime(quotaResetAt))))
            }))
          : limit === undefined
            ? h('p', { className: 'om-hint' }, t('limitsNone'))
            : h('div', { className: 'om-tiles' },
              h('div', { className: 'om-tile' },
                h('span', { className: 'om-tile-label' }, t('limitsPlan')),
                h('span', { className: 'om-tile-value' }, limit.planType ?? '—')),
              h('div', { className: 'om-tile' },
                h('span', { className: 'om-tile-label' }, t('limitsWindow')),
                h('span', { className: 'om-tile-value' },
                  limit.windowMinutes === undefined ? '—' : `${limit.windowMinutes} min`)),
              h('div', { className: 'om-tile' },
                h('span', { className: 'om-tile-label' }, t('limitsReset')),
                h('span', { className: 'om-tile-value' }, resetAt === undefined ? '—' : formatTime(resetAt)),
                remaining === undefined
                  ? null
                  : h('span', { className: 'om-tile-label' }, `${t('limitsRemaining')} ${remaining}`))),
        active
          ? h('div', { className: 'om-banner' },
            h('span', { className: 'om-banner-icon', 'aria-hidden': true }, PauseIcon()),
            h('div', { className: 'om-banner-text' },
              h('span', { className: 'om-banner-title' }, t('limitsActive')),
              remaining === undefined
                ? null
                : h('span', { className: 'om-banner-sub' }, `${t('limitsRemaining')} ${remaining}`)))
          : null,
        h('label', { className: 'om-switch-row' },
          h('span', { className: 'om-switch' },
            h('input', {
              type: 'checkbox',
              checked: draft.autoResume.enabled,
              disabled,
              onChange: event => props.onAutoResume('enabled', event.target.checked),
            }),
            h('span', { className: 'om-switch-track', 'aria-hidden': true })),
          t('autoResume')),
        h('p', { className: 'om-hint' }, t('autoResumeHint')),
        h(TextField, {
          label: t('autoResumePrompt'),
          value: draft.autoResume.prompt,
          placeholder: 'продолжи',
          disabled,
          onChange: value => props.onAutoResume('prompt', value),
        }),
        h('div', { className: 'om-row' },
          h('strong', null, t('pendingTitle')),
          pending.length === 0
            ? null
            : h('button', {
              type: 'button',
              className: 'om-btn om-btn-sm',
              disabled: disabled || busy === 'cancel-resume',
              onClick: () => props.onCancelAutoResume(),
            }, t('cancelPending'))),
        pending.length === 0
          ? h('p', { className: 'om-hint' }, t('pendingEmpty'))
          : pending.map(item => {
            const currentChat = props.activeSessionId !== undefined && item.sessionId === props.activeSessionId
            return h('div', { key: item.sessionId, className: 'om-row' },
              h('span', { className: 'om-value' },
                h('strong', null, sessionTitleOf(props.sessionById, item.sessionId)),
                ` · ${t('pendingAt')} ${formatTime(Date.parse(item.at))} · ${item.prompt}`
                + `${currentChat ? ` · ${t('activeSession')}` : ''}`
                + `${item.viaSessionId !== undefined ? ` · ${t('viaSubagentSession')}` : ''}`
                + `${item.state === 'failed' ? ` · ${t('lastResumeFailed')}${item.error ? `: ${item.error}` : ''}` : ''}`),
              h('span', { className: 'om-session-id', title: item.sessionId }, item.sessionId),
              h('button', {
                type: 'button',
                className: 'om-btn om-btn-sm',
                onClick: () => props.onOpenSession?.(item.sessionId),
              }, t('openChat')))
          }),
        limits?.lastResume === undefined
          ? null
          : h('p', { className: limits.lastResume.ok ? 'om-test om-success' : 'om-test om-error' },
            `${limits.lastResume.ok ? t('lastResumeOk') : t('lastResumeFailed')}`
            + ` · ${formatTime(Date.parse(limits.lastResume.at))}`
            + `${limits.lastResume.error ? `: ${limits.lastResume.error}` : ''}`))
    }

    /** The page itself. */
    function OAuthModelsPage(props) {
      const [lang, setLang] = React.useState('auto')
      const [langError, setLangError] = React.useState(null)
      const [langSaving, setLangSaving] = React.useState(false)
      const langTouched = React.useRef(false)
      const langSeq = React.useRef(0)
      const t = makeT(props, lang)
      const [data, setData] = React.useState(null)
      const [loadError, setLoadError] = React.useState(null)
      const [draft, setDraft] = React.useState(null)
      const [dirty, setDirty] = React.useState(false)
      const [busy, setBusy] = React.useState(null)
      const [error, setError] = React.useState(null)
      const [notice, setNotice] = React.useState(null)
      const [providerErrors, setProviderErrors] = React.useState({})
      const [callbackUrls, setCallbackUrls] = React.useState({})
      const [proxyResults, setProxyResults] = React.useState({})
      const [globalProxyResult, setGlobalProxyResult] = React.useState(null)
      const [copyStates, setCopyStates] = React.useState({})
      const refreshRef = React.useRef(null)
      const startingRef = React.useRef(false)

      const refresh = React.useCallback(async () => {
        try {
          const next = await request('state')
          setData(next)
          setLoadError(null)
          return next
        } catch (fetchError) {
          setLoadError(fetchError instanceof Error ? fetchError.message : String(fetchError))
          return null
        }
      }, [])
      refreshRef.current = refresh

      React.useEffect(() => { void refresh() }, [refresh])

      // Limits change while the page is open, and a pending continuation is
      // often discovered long after the first load.
      const [tick, setTick] = React.useState(() => Date.now())
      React.useEffect(() => {
        const timer = setInterval(() => { void refreshRef.current?.() }, 20_000)
        return () => clearInterval(timer)
      }, [])
      const loaded = data !== null
      React.useEffect(() => {
        if (!loaded) return undefined
        const timer = setInterval(() => setTick(Date.now()), 1000)
        return () => clearInterval(timer)
      }, [loaded])

      // Session rows name the pending continuations and mark the open chat.
      const sessionById = props.useSessions?.(state => state.byId)
      const activeSessionId = currentMainSessionId(sessionById)

      React.useEffect(() => {
        if (data === null || dirty) return
        setDraft(draftFromState(data))
      }, [data, dirty])

      // The saved choice arrives with the first state answer; a choice the user
      // made since then is not overwritten by a later refresh.
      React.useEffect(() => {
        if (data === null || langTouched.current) return
        if (data.pageLanguage !== undefined) setLang(data.pageLanguage)
      }, [data])

      const pendingAny = data !== null && PROVIDERS.some(provider => data.auth?.[provider]?.pending != null)
      React.useEffect(() => {
        if (!pendingAny) return undefined
        const timer = setInterval(() => { void refreshRef.current?.() }, 2500)
        return () => clearInterval(timer)
      }, [pendingAny])

      const clearProviderError = (provider) => {
        setProviderErrors(current => (current[provider] === undefined ? current : { ...current, [provider]: undefined }))
      }
      const failProvider = (provider, action, failure) => {
        setProviderErrors(current => ({
          ...current,
          [provider]: `${action}: ${failure instanceof Error ? failure.message : String(failure)}`,
        }))
      }

      const update = (provider, field, value) => {
        setDraft(current => ({
          ...current,
          providers: { ...current.providers, [provider]: { ...current.providers[provider], [field]: value } },
        }))
        setDirty(true)
        setNotice(null)
        setError(null)
        if (field === 'proxyMode' || field === 'proxyUrl' || field === 'proxyUsername') {
          setProxyResults(current => ({ ...current, [provider]: undefined }))
        }
      }
      const updateGlobal = (field, value) => {
        setDraft(current => ({ ...current, global: { ...current.global, [field]: value } }))
        setDirty(true)
        setNotice(null)
        setError(null)
        // Every provider routed through the shared proxy is affected.
        setProxyResults({})
        setGlobalProxyResult(null)
      }
      const updateAutoResume = (field, value) => {
        setDraft(current => ({ ...current, autoResume: { ...current.autoResume, [field]: value } }))
        setDirty(true)
        setNotice(null)
        setError(null)
      }
      const updateSecret = (name, value) => {
        setDraft(current => ({
          ...current,
          secrets: { ...current.secrets, [name]: value },
          clear: { ...current.clear, [name]: false },
        }))
        setDirty(true)
        setError(null)
        // A changed proxy password invalidates a previous connectivity result.
        if (name === 'globalProxyPassword') {
          setProxyResults({})
          setGlobalProxyResult(null)
        } else {
          const provider = name.startsWith('chatgpt') ? 'chatgpt' : undefined
          if (provider !== undefined && name.endsWith('ProxyPassword')) {
            setProxyResults(current => ({ ...current, [provider]: undefined }))
          }
        }
      }
      const clearSecret = (name, clear) => {
        setDraft(current => ({
          ...current,
          secrets: { ...current.secrets, [name]: '' },
          clear: { ...current.clear, [name]: clear },
        }))
        setDirty(true)
        setError(null)
        if (name === 'globalProxyPassword') {
          setProxyResults({})
          setGlobalProxyResult(null)
        } else {
          const provider = name.startsWith('chatgpt') ? 'chatgpt' : undefined
          if (provider !== undefined && name.endsWith('ProxyPassword')) {
            setProxyResults(current => ({ ...current, [provider]: undefined }))
          }
        }
      }

      const persist = async () => {
        const next = await request('settings', {
          method: 'POST',
          body: JSON.stringify(settingsPayload(draft, data)),
        })
        setData(next)
        setDraft(draftFromState(next))
        setDirty(false)
        return next
      }

      /** Open the chat a pending continuation belongs to, in the main view. */
      const openPendingSession = (sessionId) => {
        const workspace = uiWorkspaceService ?? clientCtx?.get?.('uiWorkspace')
        workspace?.openSession?.(sessionId)
      }

      const cancelPending = async () => {
        setBusy('cancel-resume')
        setError(null)
        setNotice(null)
        try {
          const next = await request('auto-resume/cancel', { method: 'POST', body: JSON.stringify({}) })
          setData(next)
          if (!dirty) setDraft(draftFromState(next))
          setNotice(t('saved'))
        } catch (cancelError) {
          setError(`${t('failed')}: ${cancelError instanceof Error ? cancelError.message : String(cancelError)}`)
        } finally {
          setBusy(null)
        }
      }

      const save = async () => {
        setBusy('save')
        setError(null)
        setNotice(null)
        try {
          await persist()
          setNotice(t('saved'))
        } catch (saveError) {
          setError(`${t('failed')}: ${saveError instanceof Error ? saveError.message : String(saveError)}`)
        } finally {
          setBusy(null)
        }
      }

      const discard = () => {
        setDraft(draftFromState(data))
        setDirty(false)
        setError(null)
        setNotice(null)
      }

      /** Save the page language on its own, leaving unsaved edits untouched. */
      const changeLanguage = async (value) => {
        if (value === lang || langSaving) return
        const previous = lang
        // Only the latest request may apply; a slower earlier answer is dropped.
        const seq = ++langSeq.current
        langTouched.current = true
        setLang(value)
        setLangError(null)
        setLangSaving(true)
        try {
          const next = await request('settings', {
            method: 'POST',
            body: JSON.stringify({ pageLanguage: value }),
          })
          if (next !== null && seq === langSeq.current) setData(next)
        } catch {
          if (seq === langSeq.current) {
            setLang(previous)
            setLangError(t('languageFailed'))
          }
        } finally {
          if (seq === langSeq.current) setLangSaving(false)
        }
      }

      /** Apply a server answer without touching unsaved edits. */
      const finish = (next) => {
        if (next !== null) setData(next)
      }

      const startSignIn = async (provider) => {
        // A fast double click must not replace the first attempt (and its state).
        if (startingRef.current) return
        startingRef.current = true
        setBusy(`start:${provider}`)
        setError(null)
        setNotice(null)
        clearProviderError(provider)
        try {
          if (dirty) {
            await persist()
            setNotice(t('saved'))
          }
          const started = await request('oauth/start', { method: 'POST', body: JSON.stringify({ provider }) })
          finish(started.state ?? null)
        } catch (failure) {
          failProvider(provider, t('startFailed'), failure)
        } finally {
          startingRef.current = false
          setBusy(null)
        }
      }

      const cancelSignIn = async (provider) => {
        setBusy(`cancel:${provider}`)
        clearProviderError(provider)
        try {
          finish(await request('oauth/cancel', { method: 'POST', body: JSON.stringify({ provider }) }))
        } catch (failure) {
          failProvider(provider, t('cancel'), failure)
        } finally {
          setBusy(null)
        }
      }

      const completeSignIn = async (provider) => {
        setBusy(`complete:${provider}`)
        setError(null)
        setNotice(null)
        clearProviderError(provider)
        try {
          finish(await request('oauth/complete', {
            method: 'POST',
            body: JSON.stringify({ provider, callbackUrl: callbackUrls[provider] ?? '' }),
          }))
          setCallbackUrls(current => ({ ...current, [provider]: '' }))
          setNotice(t('signedIn'))
        } catch (failure) {
          if (failure?.code === 'already-connected') {
            // The provider is connected; surface it as information, not a failure.
            await refresh()
            setNotice(failure.message)
          } else {
            failProvider(provider, t('completeFailed'), failure)
          }
        } finally {
          setBusy(null)
        }
      }

      const refreshToken = async (provider) => {
        setBusy(`refresh:${provider}`)
        setError(null)
        setNotice(null)
        clearProviderError(provider)
        try {
          finish(await request('oauth/refresh', { method: 'POST', body: JSON.stringify({ provider }) }))
          setNotice(t('refreshOk'))
        } catch (failure) {
          failProvider(provider, t('refreshFailed'), failure)
        } finally {
          setBusy(null)
        }
      }

      const signOut = async (provider) => {
        setBusy(`signout:${provider}`)
        setError(null)
        setNotice(null)
        clearProviderError(provider)
        try {
          finish(await request('oauth/signout', { method: 'POST', body: JSON.stringify({ provider }) }))
          setNotice(t('signOutOk'))
        } catch (failure) {
          failProvider(provider, t('signOutFailed'), failure)
        } finally {
          setBusy(null)
        }
      }

      const copySignIn = async (provider, url) => {
        const ok = await copyText(url)
        setCopyStates(current => ({ ...current, [provider]: ok ? 'copied' : 'failed' }))
        setTimeout(() => {
          setCopyStates(current => ({ ...current, [provider]: undefined }))
        }, 3000)
      }

      const testGlobalProxy = async () => {
        setBusy('test-global')
        setError(null)
        setGlobalProxyResult(null)
        try {
          const result = await request('proxy/test-global', {
            method: 'POST',
            body: JSON.stringify({
              proxy: {
                proxyUrl: draft.global.proxyUrl,
                proxyUsername: draft.global.proxyUsername,
                ...draft.secrets.globalProxyPassword !== '' && draft.clear.globalProxyPassword !== true
                  ? { proxyPassword: draft.secrets.globalProxyPassword }
                  : {},
              },
            }),
          })
          setGlobalProxyResult(result)
        } catch (failure) {
          setGlobalProxyResult({ ok: false, route: '—', error: failure instanceof Error ? failure.message : String(failure) })
        } finally {
          setBusy(null)
        }
      }

      const testProxy = async (provider) => {
        setBusy(`test:${provider}`)
        clearProviderError(provider)
        setProxyResults(current => ({ ...current, [provider]: undefined }))
        try {
          const entry = draft.providers[provider]
          const shared = entry.proxyMode === 'global'
          const passwordName = shared ? 'globalProxyPassword' : proxyPasswordName(provider)
          const typedPassword = draft.secrets[passwordName]
          const result = await request('proxy/test', {
            method: 'POST',
            body: JSON.stringify({
              provider,
              proxy: {
                proxyMode: entry.proxyMode,
                proxyUrl: shared ? draft.global.proxyUrl : entry.proxyUrl,
                proxyUsername: shared ? draft.global.proxyUsername : entry.proxyUsername,
                // Test a password the user has typed but not saved yet; a
                // cleared field tests the stored value.
                ...typedPassword !== '' && draft.clear[passwordName] !== true
                  ? { proxyPassword: typedPassword }
                  : {},
              },
            }),
          })
          setProxyResults(current => ({ ...current, [provider]: result }))
        } catch (failure) {
          failProvider(provider, t('proxyFailed'), failure)
        } finally {
          setBusy(null)
        }
      }

      if (data === null || draft === null) {
        return h('div', { className: 'om-page' },
          h('p', { className: loadError === null ? 'om-status' : 'om-error' },
            loadError === null ? t('loading') : `${t('loadFailed')}: ${loadError}`),
          loadError === null ? null : h('div', { className: 'om-row' },
            h('button', {
              className: 'om-btn',
              type: 'button',
              onClick: () => { void refresh() },
            }, t('retry'))))
      }

      const disabled = busy !== null
      const providerCards = PROVIDERS.map((provider) => {
        const entry = draft.providers[provider]
        const auth = data.auth?.[provider] ?? {}
        const providerInfo = data.providers?.[provider] ?? {}
        return h(ProviderCard, {
          key: provider,
          provider,
          draft,
          entry,
          auth,
          t,
          busy,
          disabled,
          error: providerErrors[provider],
          callbackUrl: callbackUrls[provider] ?? '',
          proxyResult: proxyResults[provider],
          copyState: copyStates[provider],
          proxyPasswordStored: auth.secrets?.proxyPassword === true,
          onCopy: copySignIn,
          redirectUri: providerInfo.callbackPath === undefined
            ? providerInfo.redirectUri ?? ''
            : `http://localhost:${entry.callbackPort}${providerInfo.callbackPath}`,
          secretStored: {},
          onChange: (field, value) => update(provider, field, value),
          onSecret: updateSecret,
          onSecretClear: clearSecret,
          onSignIn: startSignIn,
          onRefresh: refreshToken,
          onSignOut: signOut,
          onComplete: completeSignIn,
          onCancelSignIn: cancelSignIn,
          onTestProxy: testProxy,
          limits: data.limits ?? {},
          rateLimits: data.rateLimits ?? null,
          tick,
          onAutoResume: updateAutoResume,
          onCancelAutoResume: cancelPending,
          sessionById,
          activeSessionId,
          onOpenSession: openPendingSession,
          onCallbackUrl: (value) => { setCallbackUrls(current => ({ ...current, [provider]: value })) },
        })
      })

      const globalProxyStored = data.global?.secrets?.proxyPassword === true
      return h('div', { className: 'om-page' },
        h('header', { className: 'om-head' },
          h('span', { className: 'om-logo', 'aria-hidden': true }, ChatIcon()),
          h('div', { className: 'om-head-text' },
            h('h2', { className: 'om-title' }, t('chatgptName')),
            h('p', { className: 'om-intro' }, t('intro'))),
          h('div', { className: 'om-head-tools' },
            h('label', { className: 'om-check' },
              h('span', { className: 'om-lang-label' }, t('language')),
              h('select', {
                className: 'om-select om-lang-select',
                value: lang,
                disabled: disabled || langSaving,
                onChange: event => { void changeLanguage(event.target.value) },
              },
              h('option', { value: 'auto' }, t('languageAuto')),
              h('option', { value: 'ru' }, 'Русский'),
              h('option', { value: 'en' }, 'English'))),
            langError === null
              ? null
              : h('p', { className: 'om-lang-error om-error', role: 'status' }, langError))),
        loadError === null
          ? null
          : h('p', { className: 'om-notice om-error', role: 'status' }, `${t('loadFailed')}: ${loadError}`),
        providerCards,
        h('section', { className: 'om-panel' },
          h('div', { className: 'om-panel-head' },
            h('span', { className: 'om-panel-icon', 'aria-hidden': true }, GlobeIcon()),
            h('div', { className: 'om-panel-head-text' },
              h('h3', { className: 'om-card-title' }, t('globalProxyTitle')),
              h('p', { className: 'om-panel-sub' }, t('globalProxyHint')))),
          h('label', { className: 'om-switch-row' },
            h('span', { className: 'om-switch' },
              h('input', {
                type: 'checkbox',
                checked: draft.global.enabled,
                disabled,
                onChange: event => updateGlobal('enabled', event.target.checked),
              }),
              h('span', { className: 'om-switch-track', 'aria-hidden': true })),
            t('globalProxyEnabled')),
          h('div', { className: 'om-grid' },
            h(TextField, {
              label: t('proxyUrl'),
              value: draft.global.proxyUrl,
              placeholder: 'http://127.0.0.1:8080',
              disabled,
              onChange: value => updateGlobal('proxyUrl', value),
            }),
            h(TextField, {
              label: t('proxyUsername'),
              value: draft.global.proxyUsername,
              disabled,
              onChange: value => updateGlobal('proxyUsername', value),
            })),
          h(SecretField, {
            label: t('proxyPassword'),
            hint: globalProxyStored ? t('proxyPasswordSet') : t('proxyPasswordHint'),
            value: draft.secrets.globalProxyPassword,
            stored: globalProxyStored,
            clear: draft.clear.globalProxyPassword,
            clearLabel: t('proxyPasswordClear'),
            showLabel: t('show'),
            hideLabel: t('hide'),
            disabled,
            onChange: value => updateSecret('globalProxyPassword', value),
            onClear: value => clearSecret('globalProxyPassword', value),
          }),
          h('div', { className: 'om-row' },
            h('button', {
              type: 'button',
              className: 'om-btn',
              disabled: disabled || draft.global.proxyUrl.trim() === '',
              onClick: () => { void testGlobalProxy() },
            }, busy === 'test-global' ? t('testing') : t('testProxy')),
            globalProxyResult === null
              ? null
              : h('span', { className: globalProxyResult.ok ? 'om-test om-success' : 'om-test om-error' },
                globalProxyResult.ok
                  ? `${t('latency')} ${globalProxyResult.latencyMs} ms · HTTP ${globalProxyResult.status}`
                  : `${t('proxyFailed')}${globalProxyResult.route ? ` · ${globalProxyResult.route}` : ''}`
                    + `${globalProxyResult.status ? ` (HTTP ${globalProxyResult.status})` : ''}`
                    + `${globalProxyResult.error ? `: ${globalProxyResult.error}` : ''}`))),
        error === null ? null : h('p', { className: 'om-notice om-error', role: 'alert' }, error),
        notice === null ? null : h('p', { className: 'om-notice om-success', role: 'status' }, notice),
        h('div', { className: 'om-actions' },
          h('button', {
            className: 'om-btn om-btn-primary',
            type: 'button',
            disabled: disabled || !dirty,
            onClick: () => { void save() },
          }, busy === 'save' ? t('saving') : t('save')),
          h('button', {
            className: 'om-btn',
            type: 'button',
            disabled: disabled || !dirty,
            onClick: discard,
          }, t('discard'))))
    }

    /** Register the page and its copy with the browser runtime. */
    function apply(ctx) {
      clientCtx = ctx
      uiWorkspaceService = ctx.get?.('uiWorkspace') ?? null
      const locale = ctx.get?.('locale')
      if (locale !== undefined && typeof locale.register === 'function') {
        ctx.effect(() => locale.register(NS, { en, ru }), 'models-proxy: page copy')
      }
      ctx.effect(() => {
        const style = document.createElement('style')
        style.setAttribute('data-models-proxy', '')
        style.textContent = CSS
        document.head.appendChild(style)
        return () => style.remove()
      }, 'models-proxy: page styles')
      ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
        name: 'plugins.bundle.config',
        key: 'dsh-plugin-models-proxy',
        locale: NS,
      }, (props) => props.view === 'page' ? h(OAuthModelsPage, props) : null))
    }

    return { inject: ['slots', 'locale', 'uiWorkspace'], apply }
  },
})
