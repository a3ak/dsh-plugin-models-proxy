/**
 * OAuth models settings page.
 *
 * Registered into the Plugins page's `plugins.bundle.config` seat, keyed by this
 * bundle's package name, so proxy settings and sign-in buttons live on the
 * plugin's own native page instead of a separate web UI.
 *
 * This file is the lazy-CJS bundle the harness client module system serves: it
 * registers a factory, imports React from the shared module table, and talks to
 * the Host half through the same-origin API under `/api/oauth-models`.
 */
window.__ModuleLoader__.load({
  id: 'dsh-plugin-oauth-models',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    /** Locale namespace of this plugin's page copy. */
    const NS = 'oauthModels'
    /** Provider routes, in display order. */
    const PROVIDERS = ['chatgpt', 'gemini']
    /** English copy; also the key source. */
    const en = {
      intro: 'Sign in with a ChatGPT Plus or Gemini account and use those models directly in DSH. '
        + 'Tokens and secrets are stored as DSH credential records, never in configuration.',
      notSignedIn: 'Not signed in',
      routeInactive: 'Route is not active',
      loading: 'Loading settings…',
      expired: 'Session expired',
      signInAgain: 'Sign in again',
      show: 'Show',
      hide: 'Hide',
      signInHint: 'Open the sign-in page in a browser that can reach it (for example a browser with your proxy), then paste the final callback URL below. The Host exchanges the code through the configured proxy.',
      globalProxyTitle: 'Shared HTTP proxy',
      globalProxyHint: 'Providers whose outbound route is "Shared proxy" use this address and username. The password is stored as a credential record.',
      proxyGlobal: 'Shared proxy (plugin settings)',
      proxyGlobalStoredHint: 'The shared proxy password is set in the "Shared HTTP proxy" section.',
      clientIdMissingHint: 'Set the OAuth client ID in Settings to start sign-in.',
      autoRefreshFailed: 'Automatic token refresh failed',
      apiKeyActive: 'API key configured',
      geminiApiKey: 'Gemini API key',
      geminiApiKeyHint: 'Optional. A key from Google AI Studio replaces OAuth for Gemini and uses the Generative Language API; the proxy and reasoning settings still apply.',
      geminiApiKeySet: 'An API key is stored; Gemini uses it instead of OAuth.',
      geminiApiKeyClear: 'Remove the stored API key',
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
      geminiClientIdHint: 'Prefilled with the public Gemini CLI OAuth client. Replace it with your own Google Cloud "Desktop app" client if you prefer; the redirect URI below must be allowed there.',
      redirectUri: 'Redirect URI',
      redirectUriHint: 'This exact address must be allowed by the OAuth client.',
      apiBaseUrl: 'API base URL',
      models: 'Models',
      modelsHint: 'Comma or newline separated model ids advertised in the DSH model selector.',
      advertised: 'Advertised in DSH',
      projectId: 'Google Cloud project id',
      projectIdHint: 'Detected automatically after sign-in (Code Assist reports it). You can override it here.',
      proxyMode: 'Outbound route',
      proxyEnvironment: 'DSH environment proxy',
      proxyDirect: 'Direct connection',
      proxyCustom: 'Custom HTTP proxy',
      proxyUrl: 'Proxy URL',
      proxyUsername: 'Proxy username',
      proxyPassword: 'Proxy password',
      proxyPasswordHint: 'Stored as a credential record and applied to every custom proxy that names a username. Save it before testing a connection.',
      proxyPasswordSet: 'A proxy password is stored. Leave empty to keep it.',
      proxyPasswordClear: 'Clear the stored password',
      clientSecret: 'OAuth client secret',
      clientSecretHint: 'Optional. Built in for the Gemini CLI client; set it only when you replace the client with your own confidential one.',
      clientSecretSet: 'A client secret is stored. Leave empty to keep it.',
      clientSecretClear: 'Clear the stored secret',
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
      geminiName: 'Gemini',
    }

    /** Russian copy. */
    const ru = {
      intro: 'Войдите через аккаунт ChatGPT Plus или Gemini и используйте эти модели прямо в DSH. '
        + 'Токены и секреты хранятся в записях учётных данных DSH, а не в конфигурации.',
      notSignedIn: 'Вход не выполнен',
      routeInactive: 'Маршрут неактивен',
      loading: 'Загрузка настроек…',
      expired: 'Сессия истекла',
      signInAgain: 'Войдите заново',
      show: 'Показать',
      hide: 'Скрыть',
      signInHint: 'Откройте страницу входа в браузере, у которого есть к ней доступ (например, в браузере с вашим прокси), затем вставьте итоговый callback URL ниже. Обмен кода на токен Host выполняет сам через настроенный прокси.',
      globalProxyTitle: 'Общий HTTP-прокси',
      globalProxyHint: 'Провайдеры с маршрутом «Общий прокси» используют этот адрес и логин. Пароль хранится в записи учётных данных.',
      proxyGlobal: 'Общий прокси (из настроек плагина)',
      proxyGlobalStoredHint: 'Пароль общего прокси задаётся в разделе «Общий HTTP-прокси».',
      clientIdMissingHint: 'Укажите OAuth client ID в настройках, чтобы начать вход.',
      autoRefreshFailed: 'Автоматическое обновление токена не удалось',
      apiKeyActive: 'Настроен API key',
      geminiApiKey: 'Gemini API key',
      geminiApiKeyHint: 'Необязательно. Ключ из Google AI Studio заменяет OAuth для Gemini и использует Generative Language API; прокси и уровни рассуждения продолжают действовать.',
      geminiApiKeySet: 'Ключ сохранён: Gemini работает через API key, OAuth не используется.',
      geminiApiKeyClear: 'Удалить сохранённый API key',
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
      geminiClientIdHint: 'Предзаполнен публичный OAuth-клиент Gemini CLI. Можете заменить его своим клиентом Google Cloud (тип «Desktop app»); указанный ниже redirect URI должен быть разрешён в нём.',
      redirectUri: 'Redirect URI',
      redirectUriHint: 'Этот адрес должен быть разрешён в OAuth-клиенте.',
      apiBaseUrl: 'Базовый URL API',
      models: 'Модели',
      modelsHint: 'Идентификаторы моделей через запятую или с новой строки; показываются в выборе моделей DSH.',
      advertised: 'Объявлено в DSH',
      projectId: 'Идентификатор проекта Google Cloud',
      projectIdHint: 'Определяется автоматически после входа (Code Assist сообщает проект). Можно переопределить здесь.',
      proxyMode: 'Исходящий маршрут',
      proxyEnvironment: 'Прокси из окружения DSH',
      proxyDirect: 'Прямое подключение',
      proxyCustom: 'Свой HTTP-прокси',
      proxyUrl: 'URL прокси',
      proxyUsername: 'Логин прокси',
      proxyPassword: 'Пароль прокси',
      proxyPasswordHint: 'Хранится как запись учётных данных и применяется ко всем своим прокси с логином. Сохраните пароль перед проверкой соединения.',
      proxyPasswordSet: 'Пароль прокси сохранён. Оставьте пустым, чтобы не менять.',
      proxyPasswordClear: 'Удалить сохранённый пароль',
      clientSecret: 'OAuth client secret',
      clientSecretHint: 'Необязательно. Для клиента Gemini CLI уже встроен; указывайте только при замене клиента на свой конфиденциальный.',
      clientSecretSet: 'Client secret сохранён. Оставьте пустым, чтобы не менять.',
      clientSecretClear: 'Удалить сохранённый секрет',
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
      geminiName: 'Gemini',
    }

    /** Stylesheet for the page; colours inherit the harness theme. */
    const CSS = `
.om-page { display: flex; flex-direction: column; gap: 16px; max-width: 780px; padding: 4px 0 24px;
  color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 1.5; }
.om-intro { margin: 0; color: var(--dsw-alias-label-secondary); }
.om-card { border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1); padding: 14px 16px; display: flex; flex-direction: column; gap: 12px; }
.om-card-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.om-card-title { margin: 0; font-size: 14px; font-weight: 600; }
.om-status { display: inline-flex; align-items: center; color: var(--dsw-alias-label-secondary); }
.om-dot { display: inline-block; width: 7px; height: 7px; margin-right: 6px; border-radius: 50%;
  background: var(--dsw-alias-state-idle-primary); }
.om-dot-ok { background: var(--dsw-alias-state-success-primary); }
.om-dot-warn { background: var(--dsw-alias-state-warn-primary); }
.om-status-ok { color: var(--dsw-alias-state-success-primary); }
.om-status-warn { color: var(--dsw-alias-state-warn-primary); }
.om-spacer { flex: 1; }
.om-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.om-row > .om-input { flex: 1 1 220px; width: auto; min-width: 0; }
.om-btn { appearance: none; display: inline-flex; align-items: center; border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 7px; background: var(--dsw-alias-bg-layer-2); color: inherit; font: inherit; padding: 5px 12px;
  cursor: pointer; text-decoration: none; }
.om-btn:hover:not(:disabled) { border-color: var(--dsw-alias-brand-primary); }
.om-btn:disabled { opacity: .55; cursor: default; }
.om-btn-primary { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); font-weight: 550; }
.om-btn-danger { color: var(--dsw-alias-state-error-primary); }
.om-btn-sm { padding: 3px 9px; font-size: 12px; }
.om-field { display: flex; flex-direction: column; gap: 5px; }
.om-label { font-weight: 550; }
.om-input, .om-select, .om-textarea { font: inherit; color: inherit; background: var(--dsw-alias-bg-base);
  border: 1px solid var(--dsw-alias-border-l2); border-radius: 7px; padding: 6px 9px; width: 100%; box-sizing: border-box; }
.om-input:focus, .om-select:focus, .om-textarea:focus { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: -1px; }
.om-textarea { resize: vertical; min-height: 62px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.om-hint { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.om-details { border-top: 1px solid var(--dsw-alias-border-l1); padding-top: 10px; }
.om-summary { cursor: pointer; color: var(--dsw-alias-label-secondary); font-weight: 550; }
.om-details[open] .om-summary { margin-bottom: 12px; }
.om-grid { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); }
.om-notice { margin: 0; padding: 7px 10px; border-radius: 7px; background: var(--dsw-alias-bg-layer-2); }
.om-notice > p { margin: 0; }
.om-signin { display: flex; flex-direction: column; gap: 8px; }
.om-signin-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.om-redirect { margin-top: 2px; }
.om-callback { margin-top: 2px; }
.om-code { display: inline-block; max-width: 100%; overflow-wrap: anywhere; vertical-align: top; }
.om-error { color: var(--dsw-alias-state-error-primary); }
.om-success { color: var(--dsw-alias-state-success-primary); }
.om-url { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
.om-code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px;
  background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 7px; padding: 5px 8px; overflow-wrap: anywhere; }
.om-link { color: var(--dsw-alias-brand-primary); }
.om-actions { position: sticky; bottom: 0; display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  padding: 10px 0; background: linear-gradient(to top, var(--dsw-alias-bg-base) 70%, transparent); }
.om-check { display: flex; align-items: center; gap: 7px; }
.om-check input { width: auto; }
.om-test { margin: 0; font-size: 12px; }
`

    /** The current UI language, used only when the locale service is missing. */
    function fallbackLanguage() {
      const lang = document.documentElement.lang || navigator.language || 'en'
      return String(lang).toLowerCase().startsWith('ru') ? 'ru' : 'en'
    }

    /** Build a translator that prefers the harness locale service. */
    function makeT(props) {
      const dict = fallbackLanguage() === 'ru' ? ru : en
      return (key) => {
        const translated = props?.t?.(key)
        if (typeof translated === 'string' && translated !== '' && translated !== key) return translated
        return dict[key] ?? en[key] ?? key
      }
    }

    /** Join the API path onto the page's own origin. */
    function apiUrl(path) {
      return new URL('api/oauth-models/' + path, document.baseURI).toString()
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
          proxyUrl: data?.global?.proxyUrl ?? '',
          proxyUsername: data?.global?.proxyUsername ?? '',
        },
        secrets: {
          globalProxyPassword: '',
          chatgptProxyPassword: '',
          geminiProxyPassword: '',
          geminiClientSecret: '',
          geminiApiKey: '',
        },
        clear: {
          globalProxyPassword: false,
          chatgptProxyPassword: false,
          geminiProxyPassword: false,
          geminiClientSecret: false,
          geminiApiKey: false,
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
      for (const name of ['globalProxyPassword', 'chatgptProxyPassword', 'geminiProxyPassword', 'geminiClientSecret', 'geminiApiKey']) {
        if (draft.clear[name]) secrets[name] = null
        else if (draft.secrets[name] !== '') secrets[name] = draft.secrets[name]
      }
      const global = {}
      if (draft.global.proxyUrl !== (data?.global?.proxyUrl ?? '')) global.proxyUrl = draft.global.proxyUrl
      if (draft.global.proxyUsername !== (data?.global?.proxyUsername ?? '')) global.proxyUsername = draft.global.proxyUsername
      return {
        providers,
        secrets,
        ...Object.keys(global).length === 0 ? {} : { global },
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

    /** One provider card: status, sign-in actions, outbound route, and settings. */
    function ProviderCard(props) {
      const { provider, draft, entry, auth, t, busy, callbackUrl, proxyResult, disabled, error, copyState } = props
      const title = provider === 'chatgpt' ? t('chatgptName') : t('geminiName')
      const update = (field, value) => props.onChange(field, value)
      const signedIn = auth?.signedIn === true
      const expired = signedIn && auth.expired === true
      const pending = auth?.pending ?? null
      const working = busy !== null
      const needsClientId = entry.clientId.trim() === ''
      const apiKeyActive = provider === 'gemini' && props.secretStored.geminiApiKey
      const detailsRef = React.useRef(null)
      // The coloured dot carries the state; the text stays label-coloured for contrast.
      const statusClass = 'om-status'
      const dotClass = expired ? 'om-dot om-dot-warn' : signedIn ? 'om-dot om-dot-ok' : 'om-dot'
      return h('section', { className: 'om-card' },
        h('div', { className: 'om-card-head' },
          h('h3', { className: 'om-card-title' }, title),
          h('span', { className: statusClass },
            h('span', { className: dotClass, 'aria-hidden': true }),
            signedIn
              ? `${expired ? t('expired') : t('signedIn')}${auth.email ? ` · ${auth.email}` : ''}`
                + `${auth.expiresAt ? ` · ${t('expires')} ${formatTime(auth.expiresAt)}` : ''}`
              : apiKeyActive ? t('apiKeyActive') : t('notSignedIn')),
          auth.active === false ? h('span', { className: 'om-status om-status-warn' }, t('routeInactive')) : null,
          h('span', { className: 'om-spacer' }),
          h('label', { className: 'om-check' },
            h('input', {
              type: 'checkbox',
              checked: entry.enabled,
              disabled,
              onChange: event => update('enabled', event.target.checked),
            }),
            t('enabled'))),
        entry.enabled ? null : h('p', { className: 'om-hint' }, t('enabledHint')),
        error ? h('p', { className: 'om-notice om-error', role: 'alert' }, error) : null,
        auth?.refreshError
          ? h('p', { className: 'om-hint om-status-warn' }, `${t('autoRefreshFailed')}: ${auth.refreshError}`)
          : null,
        auth?.notice
          ? h('p', { className: 'om-hint om-status-warn' }, auth.notice)
          : null,
        (entry.proxyMode === 'custom' || entry.proxyMode === 'global') && entry.proxyUrl.trim() === ''
          ? h('p', { className: 'om-hint om-status-warn' }, t('proxyUrlMissing'))
          : null,
        h('div', { className: 'om-row' },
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
            }, t('complete')))),
        h('div', { className: 'om-grid' },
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
            ? h(TextField, {
              label: t('proxyUrl'),
              value: entry.proxyUrl,
              placeholder: 'http://127.0.0.1:8080',
              disabled,
              onChange: value => update('proxyUrl', value),
            })
            : null,
          entry.proxyMode === 'custom'
            ? h(TextField, {
              label: t('proxyUsername'),
              value: entry.proxyUsername,
              disabled,
              onChange: value => update('proxyUsername', value),
            })
            : null,
          entry.proxyMode === 'global'
            ? h('p', { className: 'om-hint' }, t('proxyGlobalStoredHint'))
            : null),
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
        provider === 'gemini'
          ? h(SecretField, {
            label: t('geminiApiKey'),
            hint: apiKeyActive ? t('geminiApiKeySet') : t('geminiApiKeyHint'),
            value: draft.secrets.geminiApiKey,
            stored: props.secretStored.geminiApiKey,
            clear: draft.clear.geminiApiKey,
            clearLabel: t('geminiApiKeyClear'),
            showLabel: t('show'),
            hideLabel: t('hide'),
            disabled,
            onChange: value => props.onSecret('geminiApiKey', value),
            onClear: value => props.onSecretClear('geminiApiKey', value),
          })
          : null,
        h('div', { className: 'om-row' },
          h('button', {
            type: 'button',
            className: 'om-btn om-btn-sm',
            disabled: working || disabled,
            onClick: () => props.onTestProxy(provider),
          }, busy === `test:${provider}` ? t('testing') : t('testProxy')),
          proxyResult === undefined || proxyResult === null
            ? null
            : h('span', { className: proxyResult.ok ? 'om-test om-success' : 'om-test om-error' },
              proxyResult.ok
                ? `${t('proxyOk')} · ${proxyResult.route} · HTTP ${proxyResult.status} · ${t('latency')} ${proxyResult.latencyMs} ms`
                : `${t('proxyFailed')} · ${proxyResult.route}`
                  + `${proxyResult.status ? ` (HTTP ${proxyResult.status})` : ''}`
                  + `${proxyResult.error ? `: ${proxyResult.error}` : ''}`)),
        h('details', { className: 'om-details', ref: detailsRef },
          h('summary', { className: 'om-summary' }, t('settings')),
          h('div', { className: 'om-grid' },
            h(TextField, {
              label: t('clientId'),
              hint: provider === 'gemini' ? t('geminiClientIdHint') : t('clientIdHint'),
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
            provider === 'gemini'
              ? h(TextField, {
                label: t('projectId'),
                hint: t('projectIdHint'),
                value: entry.projectId,
                disabled,
                onChange: value => update('projectId', value),
              })
              : null,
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
          }),
          provider === 'gemini'
            ? h(SecretField, {
              label: t('clientSecret'),
              hint: props.secretStored.geminiClientSecret ? t('clientSecretSet') : t('clientSecretHint'),
              value: draft.secrets.geminiClientSecret,
              stored: props.secretStored.geminiClientSecret,
              clear: draft.clear.geminiClientSecret,
              clearLabel: t('clientSecretClear'),
              showLabel: t('show'),
              hideLabel: t('hide'),
              disabled,
              onChange: value => props.onSecret('geminiClientSecret', value),
              onClear: value => props.onSecretClear('geminiClientSecret', value),
            })
            : null))
    }

    /** The page itself. */
    function OAuthModelsPage(props) {
      const t = makeT(props)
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

      React.useEffect(() => {
        if (data === null || dirty) return
        setDraft(draftFromState(data))
      }, [data, dirty])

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
          const provider = name.startsWith('chatgpt') ? 'chatgpt' : name.startsWith('gemini') ? 'gemini' : undefined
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
          const provider = name.startsWith('chatgpt') ? 'chatgpt' : name.startsWith('gemini') ? 'gemini' : undefined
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
          secretStored: {
            geminiClientSecret: auth.secrets?.geminiClientSecret === true,
            geminiApiKey: auth.secrets?.apiKey === true,
          },
          onChange: (field, value) => update(provider, field, value),
          onSecret: updateSecret,
          onSecretClear: clearSecret,
          onSignIn: startSignIn,
          onRefresh: refreshToken,
          onSignOut: signOut,
          onComplete: completeSignIn,
          onCancelSignIn: cancelSignIn,
          onTestProxy: testProxy,
          onCallbackUrl: (value) => { setCallbackUrls(current => ({ ...current, [provider]: value })) },
        })
      })

      const globalProxyStored = data.global?.secrets?.proxyPassword === true
      return h('div', { className: 'om-page' },
        h('p', { className: 'om-intro' }, t('intro')),
        loadError === null
          ? null
          : h('p', { className: 'om-notice om-error', role: 'status' }, `${t('loadFailed')}: ${loadError}`),
        h('section', { className: 'om-card' },
          h('div', { className: 'om-card-head' },
            h('h3', { className: 'om-card-title' }, t('globalProxyTitle'))),
          h('p', { className: 'om-hint' }, t('globalProxyHint')),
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
              className: 'om-btn om-btn-sm',
              disabled: disabled || draft.global.proxyUrl.trim() === '',
              onClick: () => { void testGlobalProxy() },
            }, busy === 'test-global' ? t('testing') : t('testProxy')),
            globalProxyResult === null
              ? null
              : h('span', { className: globalProxyResult.ok ? 'om-test om-success' : 'om-test om-error' },
                globalProxyResult.ok
                  ? `${t('proxyOk')} · ${globalProxyResult.route} · HTTP ${globalProxyResult.status} · ${t('latency')} ${globalProxyResult.latencyMs} ms`
                  : `${t('proxyFailed')}${globalProxyResult.route ? ` · ${globalProxyResult.route}` : ''}`
                    + `${globalProxyResult.status ? ` (HTTP ${globalProxyResult.status})` : ''}`
                    + `${globalProxyResult.error ? `: ${globalProxyResult.error}` : ''}`))),
        providerCards,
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
      const locale = ctx.get?.('locale')
      if (locale !== undefined && typeof locale.register === 'function') {
        ctx.effect(() => locale.register(NS, { en, ru }), 'oauth-models: page copy')
      }
      ctx.effect(() => {
        const style = document.createElement('style')
        style.setAttribute('data-oauth-models', '')
        style.textContent = CSS
        document.head.appendChild(style)
        return () => style.remove()
      }, 'oauth-models: page styles')
      ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
        name: 'plugins.bundle.config',
        key: 'dsh-plugin-oauth-models',
        locale: NS,
      }, (props) => props.view === 'page' ? h(OAuthModelsPage, props) : null))
    }

    return { inject: ['slots', 'locale'], apply }
  },
})
