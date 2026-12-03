/**
 * Native DSH reasoning metadata for the Codex routes. Only verified
 * capabilities are advertised; an unknown model gets none.
 */
const EFFORT_NAMES = {
  off: 'Off', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high',
}

const CODEX = { efforts: ['off', 'low', 'medium', 'high', 'xhigh'], defaultEffort: 'medium' }

/** Exact-model reasoning declaration consumed by DSH's native model selector. */
export function reasoningForModel(provider, model) {
  if (provider !== 'chatgpt') return undefined
  return {
    efforts: CODEX.efforts.map(id => ({ id, name: EFFORT_NAMES[id] })),
    defaultEffort: CODEX.defaultEffort,
  }
}
