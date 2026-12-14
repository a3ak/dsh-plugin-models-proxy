/** Resolve durable DSH attachments before the synchronous Codex wire projection. */
export async function prepareChatGptImages(options, { attachments, imageHandle, offloadedImage, imageTarget }) {
  const versions = new Map()
  const messages = []
  for (const message of options.messages) {
    if (!Array.isArray(message.content)) { messages.push(message); continue }
    const content = []
    for (const block of message.content) {
      if (block.type !== 'image') { content.push(block); continue }
      if (message.role !== 'user' && message.role !== 'tool') {
        throw new Error(`ChatGPT cannot represent an image in a ${message.role} message`)
      }
      options.signal?.throwIfAborted()
      const ref = block.attachment
      if (ref === null || typeof ref !== 'object' || typeof ref.attachmentId !== 'string') {
        throw new Error('ChatGPT image input must name a durable DSH attachment')
      }
      if (block.offloaded === true) {
        content.push({ type: 'text', text: offloadedImage(ref) })
        continue
      }
      if (!attachments?.readImageRequest) throw new Error('ChatGPT image input requires the DSH attachments service')
      // Match LlmAdapter.imageRequestTarget: preserve normalized image dimensions.
      // The service validates the durable ref; never interpret it as a path or URL.
      let version = versions.get(ref.attachmentId)
      if (version === undefined) {
        const target = imageTarget === undefined
          ? { width: ref.width, height: ref.height, maxImageBytes: ref.bytes, imageTargetBytes: ref.bytes }
          : imageTarget(ref)
        version = await attachments.readImageRequest(ref, target, options.signal)
        if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(version.mediaType) || !(version.data instanceof Uint8Array) || version.data.byteLength === 0) {
          throw new Error('DSH attachments returned an invalid request image')
        }
        versions.set(ref.attachmentId, version)
      }
      content.push({ type: 'text', text: imageHandle(ref, version) })
      // Internal request-only block; the durable history is never mutated.
      content.push({ type: 'image', imageUrl: `data:${version.mediaType};base64,${Buffer.from(version.data).toString('base64')}` })
    }
    messages.push({ ...message, content })
  }
  return { ...options, messages }
}

/** A raw durable image must not disappear if a caller skipped preparation. */
export function imageInput(block) {
  if (typeof block.imageUrl !== 'string' || !/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+=*$/.test(block.imageUrl)) {
    throw new Error('ChatGPT image was not prepared from a DSH attachment')
  }
  return { type: 'input_image', image_url: block.imageUrl, detail: 'auto' }
}

/** Preserve text/image order, including image-only inputs. */
export function inputContent(content) {
  if (typeof content === 'string') return [{ type: 'input_text', text: content }]
  return (content ?? []).flatMap(block => {
    if (block.type === 'text') return [{ type: 'input_text', text: block.text }]
    if (block.type === 'image') return [imageInput(block)]
    return []
  })
}
