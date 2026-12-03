/**
 * Parse the Code Assist `loadCodeAssist` answer. Google may report a project,
 * or explain that the account has no usable tier: the individual free tier is
 * refused for this OAuth client, and the standard tier needs a licensed Google
 * Cloud project. Turning that into one actionable notice keeps the settings
 * page honest instead of showing a bare 403 later.
 */

/**
 * @param {unknown} payload - parsed `loadCodeAssist` JSON.
 * @returns {{ project: string, notice?: string }} the project to adopt and an optional user-facing notice.
 */
export function codeAssistStatus(payload) {
  const project = payload !== null && typeof payload === 'object'
    && typeof payload.cloudaicompanionProject === 'string'
    ? payload.cloudaicompanionProject.trim()
    : ''
  if (project !== '') return { project }
  const ineligible = Array.isArray(payload?.ineligibleTiers) ? payload.ineligibleTiers : []
  const allowed = Array.isArray(payload?.allowedTiers) ? payload.allowedTiers : []
  const freeTier = ineligible.find(tier => tier !== null && typeof tier === 'object' && tier.tierId === 'free-tier')
  if (freeTier?.reasonCode === 'UNSUPPORTED_CLIENT') {
    return {
      project,
      notice: 'Google отключил бесплатный Code Assist для этого OAuth-клиента. '
        + 'Нужен проект Google Cloud с лицензией Code Assist (поле «Google Cloud project id»). '
        + 'Веб-подписка Gemini PRO не даёт API-доступа.',
    }
  }
  const standard = allowed.find(tier => tier !== null && typeof tier === 'object' && tier.id === 'standard-tier')
  if (standard?.userDefinedCloudaicompanionProject === true) {
    return {
      project,
      notice: 'Google требует указать проект Google Cloud с лицензией Code Assist '
        + 'в поле «Google Cloud project id».',
    }
  }
  return { project }
}
