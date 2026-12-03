/**
 * One source of truth for native DSH reasoning metadata and Gemini wire controls.
 * Do not infer capabilities for arbitrary future model ids: add a verified family
 * here before advertising controls. Gemini 2.5 uses budgets; Gemini 3 uses levels.
 */
const EFFORT_NAMES = {
  off: 'Off', minimal: 'Minimal', low: 'Low', medium: 'Medium', high: 'High',
  xhigh: 'Extra high', auto: 'Auto (dynamic)',
}

const CODEX = { efforts: ['off', 'low', 'medium', 'high', 'xhigh'], defaultEffort: 'medium' }
const PRO_25 = {
  budgets: { low: 1024, medium: 8192, high: 32768, auto: -1 },
  defaultEffort: 'auto',
}
const FLASH_25 = {
  budgets: { off: 0, low: 1024, medium: 8192, high: 24576, auto: -1 },
  defaultEffort: 'auto',
}
const FLASH_LITE_25 = { ...FLASH_25, defaultEffort: 'off' }
const PRO_3 = { levels: ['low', 'high'], defaultEffort: 'high' }
const PRO_31 = { levels: ['low', 'medium', 'high'], defaultEffort: 'high' }
const FLASH_3 = { levels: ['minimal', 'low', 'medium', 'high'], defaultEffort: 'high' }
const CLAUDE_ADAPTIVE = { efforts: ['low', 'medium', 'high', 'xhigh'], defaultEffort: 'high' }
// DSH accepts only its known effort ids; Kimi's wire "max" is advertised as xhigh.
const KIMI = { efforts: ['low', 'high', 'xhigh'], defaultEffort: 'high' }

function geminiCapability(model) {
  if (/^gemini-2\.5-flash-lite(?:-|$)/.test(model)) return FLASH_LITE_25
  if (/^gemini-2\.5-flash(?:-|$)/.test(model)) return FLASH_25
  if (/^gemini-2\.5-pro(?:-|$)/.test(model)) return PRO_25
  if (/^gemini-3\.1-pro(?:-|$)/.test(model)) return PRO_31
  if (/^gemini-3-pro(?:-|$)/.test(model)) return PRO_3
  if (/^gemini-3-flash(?:-|$)/.test(model)) return FLASH_3
  return undefined
}

/** Exact-model reasoning declaration consumed by DSH's native model selector. */
export function reasoningForModel(provider, model) {
  const capability = provider === 'chatgpt' ? CODEX
    : provider === 'claude' ? CLAUDE_ADAPTIVE
    : provider === 'kimi' ? KIMI
    : provider === 'gemini' ? geminiCapability(model) : undefined
  if (capability === undefined) return undefined
  const ids = capability.efforts ?? capability.levels ?? Object.keys(capability.budgets)
  return {
    efforts: ids.map(id => ({
      id,
      name: EFFORT_NAMES[id],
      ...capability.budgets === undefined ? {} : {
        description: id === 'auto' ? 'Dynamic thinking budget chosen by Gemini.'
          : `Thinking budget: ${capability.budgets[id]} tokens.`,
      },
    })),
    defaultEffort: capability.defaultEffort,
  }
}

/**
 * Map a harness effort onto Anthropic adaptive thinking.
 * @param {string} effort - selected effort.
 * @returns {{ thinking: object, output_config: object }} request fields.
 */
export function claudeThinkingConfig(effort) {
  if (!CLAUDE_ADAPTIVE.efforts.includes(effort)) {
    throw new Error(`Unsupported reasoning effort "${effort}" for Claude.`)
  }
  return {
    thinking: { type: 'adaptive', display: 'summarized' },
    output_config: { effort },
  }
}

/**
 * Map a harness effort onto Kimi's OpenAI-compatible reasoning effort.
 * @param {string} effort - selected effort.
 * @returns {'low' | 'high' | 'max'} the wire value.
 */
export function kimiReasoningEffort(effort) {
  if (effort === 'low') return 'low'
  if (effort === 'high') return 'high'
  if (effort === 'max' || effort === 'xhigh') return 'max'
  if (effort === 'medium') return 'high'
  throw new Error(`Unsupported reasoning effort "${effort}" for Kimi.`)
}

/** Serialize only a supported explicit choice. Undefined leaves Google's default. */
export function geminiThinkingConfig(model, effort) {
  if (effort === undefined) return undefined
  const capability = geminiCapability(model)
  if (capability?.budgets !== undefined && Object.hasOwn(capability.budgets, effort)) {
    return { thinkingBudget: capability.budgets[effort], includeThoughts: effort !== 'off' }
  }
  if (capability?.levels?.includes(effort)) {
    return { thinkingLevel: effort.toUpperCase(), includeThoughts: true }
  }
  throw new Error(`Unsupported reasoning effort "${effort}" for Gemini model "${model}".`)
}
