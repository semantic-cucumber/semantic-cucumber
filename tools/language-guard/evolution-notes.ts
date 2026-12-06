// A reader without docs/evolutions sees « (103) » as noise: the notes are the maintainers' history, not the user's.
const EVOLUTION_NUMBER = /\((?:docs\/evolutions\/)?(?:0\d\d|1\d\d)(?:\s*(?:·|§|lot|,)[^()]*|\s+[A-Z]\d+)?\)|docs\/evolutions\/\d{3}/;
// The same notes written inside a sentence: « 088 · 14 », « 047 §9 », « fiche 158 », « §9 point 14 », « , 032) ».
const EVOLUTION_NUMBER_IN_PROSE = /\b(?:0\d\d|1\d\d)\s?(?:·|§)|\bfiche \d{3}\b|§\s?\d|,\s?(?:0\d\d|1\d\d)\)/;
// And the ids of a note's findings: « (R9) », « (J2, J3) », « 064, C5: », « Essai 2 bis, D1: », « O81: ».
const FINDING_ID = /\([A-Z]{1,2}\d{1,3}[a-z]?(?:,\s?[A-Z]{1,2}\d{1,3}[a-z]?)*\)|\b(?:0\d\d|1\d\d),\s?[A-Z]\d|\bEssai \d|(?:^|\/\/\s*|\*\s*)[A-Z]{1,2}\d{1,3}[a-z]?:/;
// And a note dated by its number: « frozen before 121 », « since 132 », « at lot 13 », « (020/023) ».
const DATED_BY_NOTE = /\b(?:before|since|after|until) (?:0\d\d|1\d\d)\b(?!\s?(?:ms|px|%|s|KB|scenarios|steps|lines)\b)|\((?:0\d\d|1\d\d)\/|\b[Ll]ot \d/;
export const namesAnEvolution = (text: string): boolean =>
  EVOLUTION_NUMBER.test(text) || EVOLUTION_NUMBER_IN_PROSE.test(text) || FINDING_ID.test(text) || DATED_BY_NOTE.test(text);
