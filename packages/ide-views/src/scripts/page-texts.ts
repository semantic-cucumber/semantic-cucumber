export function pageTexts<Texts extends object>(): Texts {
  const { texts } = document.body.dataset;
  if (texts === undefined) throw new Error('The page carries no texts: pageDocument takes them.');
  return JSON.parse(texts) as Texts;
}
