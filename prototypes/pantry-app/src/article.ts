/** "a bag", "an apple", "a unit": a word with its article. */
export const withA = (word: string) => `${/^(?!uni|use|eu)[aeiou]/i.test(word) ? "an" : "a"} ${word}`
