/*
 * The NI Knowledge attribution gate.
 *
 * The fixtures below are the SHAPE of the six rows that were live in Production
 * on 15 December 2026: status 'published', author_id NULL, body NULL, on
 * clinical subjects. The design source's own note says those six "stay off until
 * re-authored", and they were not off.
 *
 * Both the negative and the positive matter. A gate that hides everything would
 * pass the negatives and destroy the library, so every refusal here is paired
 * with the same row made publishable by the one change that should unblock it.
 */
import { describe, it, expect } from 'vitest'
import { isPubliclyAttributed, attributedAuthor } from './knowledgeAttribution'

const unsigned = (resource_type: string) => ({
  resource_type,
  body: null,
  profiles: null,
})

describe('isPubliclyAttributed', () => {
  it('refuses an unsigned article — the live shape of all six rows', () => {
    expect(isPubliclyAttributed(unsigned('article'))).toBe(false)
  })

  it('refuses an unsigned guide', () => {
    expect(isPubliclyAttributed(unsigned('guide'))).toBe(false)
  })

  it('refuses an article with an author but no body', () => {
    expect(isPubliclyAttributed({
      resource_type: 'article',
      body: null,
      profiles: { full_name: 'A Practitioner' },
    })).toBe(false)
  })

  it('refuses an article with a body but no named author', () => {
    expect(isPubliclyAttributed({
      resource_type: 'article',
      body: 'Several paragraphs of health education.',
      profiles: null,
    })).toBe(false)
  })

  it('refuses whitespace standing in for an author or a body', () => {
    expect(isPubliclyAttributed({
      resource_type: 'article',
      body: '   \n  ',
      profiles: { full_name: '  ' },
    })).toBe(false)
  })

  it('POSITIVE — permits an article once it has both', () => {
    expect(isPubliclyAttributed({
      resource_type: 'guide',
      body: 'Several paragraphs of health education.',
      profiles: { full_name: 'A Practitioner' },
    })).toBe(true)
  })

  it('POSITIVE — permits it when the join arrives as an array, as PostgREST may send it', () => {
    expect(isPubliclyAttributed({
      resource_type: 'article',
      body: 'Several paragraphs of health education.',
      profiles: [{ full_name: 'A Practitioner' }],
    })).toBe(true)
  })

  it('leaves a link out alone — it is a recommendation, not NI writing', () => {
    for (const t of ['video_link', 'podcast_link', 'external_link']) {
      expect(isPubliclyAttributed(unsigned(t))).toBe(true)
    }
  })

  it('treats an unknown or missing type as a link rather than silently hiding it', () => {
    expect(isPubliclyAttributed({ resource_type: null, body: null, profiles: null })).toBe(true)
  })
})

describe('attributedAuthor', () => {
  it('reads the name through either join shape', () => {
    expect(attributedAuthor({ profiles: { full_name: 'A Practitioner' } })).toBe('A Practitioner')
    expect(attributedAuthor({ profiles: [{ full_name: 'A Practitioner' }] })).toBe('A Practitioner')
  })

  it('is null when nobody is named', () => {
    expect(attributedAuthor({ profiles: null })).toBeNull()
    expect(attributedAuthor({ profiles: { full_name: '   ' } })).toBeNull()
  })
})
