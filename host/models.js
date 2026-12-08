/**
 * Model catalog projection for the two provider routes: what the DSH model
 * selector advertises and what one exact model route reports about itself.
 */
import {
  FALLBACK_CONTEXT_WINDOW,
  MODEL_CATALOG,
  providerSettings,
} from './config.js'
import { reasoningForModel } from './reasoning.js'

/** One advertised model entry for a provider route. */
export function modelInfo(provider, id) {
  const meta = MODEL_CATALOG[provider]?.[id]
  return {
    provider,
    id,
    name: meta?.name ?? id,
    ...meta?.description === undefined ? {} : { description: meta.description },
    // Omitted means "unknown", which DSH lets through untouched. Only a
    // catalog entry that truly knows its modalities may narrow the route.
    ...meta?.inputModalities === undefined ? {} : { inputModalities: [...meta.inputModalities] },
  }
}

/** Exact-route metadata, with the catalog capability or the fallback window. */
export function resolvedModelInfo(provider, id) {
  const meta = MODEL_CATALOG[provider]?.[id]
  const reasoning = reasoningForModel(provider, id)
  return {
    ...modelInfo(provider, id),
    context: { contextWindow: meta?.contextWindow ?? FALLBACK_CONTEXT_WINDOW },
    ...meta?.maxTokens === undefined ? {} : { defaultMaxTokens: meta.maxTokens },
    ...reasoning === undefined ? {} : { reasoning },
  }
}

/** Every configured model for one provider, in configured order. */
export function modelsFor(provider, values) {
  return providerSettings(values, provider).models.map(id => modelInfo(provider, id))
}
