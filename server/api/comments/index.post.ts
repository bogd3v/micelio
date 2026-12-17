import { randomUUID } from 'node:crypto'
import type { Comment, GuestComment } from '~/interfaces/comment'
import { toPublicComment } from '~/helpers/comments'
import { withoutUndefined } from '~/helpers/site'
import { guestCommentSchema } from '../../schemas/comments'
import { ipBucket } from '../../lib/clientIp'

export default defineEventHandler(async (event): Promise<Comment> => {
  assertSameOrigin(event)
  const relation = commentRelation(event)
  const input = await validBody(event, guestCommentSchema, () => problem('invalidInput', { message: 'Content, author name and a valid email are required' }))
  const locale = commentLocale(input.locale)
  const comment: GuestComment = {
    author: { id: `guest-${randomUUID()}`, ...withoutUndefined(input.author) },
    content: input.content,
    ...(input.threadOf ? { threadOf: input.threadOf } : {}),
  }
  assertRateLimit(event, 'commentPerIp', ipBucket(clientIp(event)))

  const url = `/api/comments/${relation}`

  try {
    const response = await strapiFetch<Comment>(url, {
      event,
      method: 'POST',
      body: { ...comment, locale },
    })
    return toPublicComment(response)
  } catch (error: unknown) {
    rethrowUpstreamRateLimit(event, error)
    logError('cms.comment', 'Posting the comment failed', { event, error })
    throw upstreamFailure(error, 'Failed to post comment', [400, 404])
  }
})
