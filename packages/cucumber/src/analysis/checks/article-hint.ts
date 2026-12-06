import type { MessageKey, Translate } from '../../i18n';
import { parsePhrase, type ParsedPhrase } from '../../vocabulary/steps/phrase';

/** A phrase a step would match, had its actor placeholder taken the article the step writes. */
export interface ArticleHint {
  /** The phrase as declared. */
  readonly phrase: string;
  /** The placeholder with its optional article, as the phrase should write it: `(the ){customer}`. */
  readonly placeholder: string;
}

export interface ArticleMatcher {
  matches(text: string, pattern: string): boolean;
  isActorType(typeName: string | undefined): boolean;
}

const ARTICLES = ['the', 'a', 'an'];

/**
 * Why a step written `the customer …` matches nothing: an actor placeholder holds the word of its
 * type, never the article, and a reader takes it for a typo in the sentence. Only a phrase the step
 * would then match is suggested — never a guess.
 */
export function articleHint(text: string, phrases: readonly string[], matcher: ArticleMatcher): ArticleHint | undefined {
  if (phrases.some((phrase) => matcher.matches(text, phrase))) return undefined;
  for (const phrase of phrases) {
    for (const placeholder of actorPlaceholders(phrase, matcher)) {
      for (const article of ARTICLES) {
        const withArticle = `(${article} )${placeholder}`;
        if (phrase.includes(`${article} ${placeholder}`)) continue;
        if (matcher.matches(text, phrase.replace(placeholder, withArticle))) return { phrase, placeholder: withArticle };
      }
    }
  }
  return undefined;
}

/** The end-of-run note: each undefined step an article keeps from matching, with its phrase. */
export function describeArticleHints(
  undefinedSteps: readonly string[],
  phrases: readonly string[],
  matcher: ArticleMatcher,
  translate: Translate<MessageKey>,
): string[] {
  const lines = undefinedSteps.flatMap((text) => {
    const hint = articleHint(text, phrases, matcher);
    return hint === undefined
      ? []
      : [`  ${translate('console.quoted', { text })}  — ${translate('check.articleHint', { placeholder: hint.placeholder, phrase: hint.phrase })}`];
  });
  return lines.length === 0 ? [] : ['', translate('run.articleHints'), ...lines];
}

function actorPlaceholders(phrase: string, matcher: ArticleMatcher): string[] {
  const parsed = readPhrase(phrase);
  if (parsed === undefined) return [];
  return parsed.slots
    .filter((slot) => matcher.isActorType(slot.type.kind === 'named' ? slot.type.name : undefined))
    .map((slot) => slot.written);
}

function readPhrase(phrase: string): ParsedPhrase | undefined {
  try {
    return parsePhrase(phrase);
  } catch {
    return undefined;
  }
}
