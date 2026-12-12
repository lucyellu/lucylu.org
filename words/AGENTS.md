# Words list: how to add a word

This folder is Lucy's list of words she has come across lately: words that are not new to the world but are new (or nearly new) to her, "word of the day" style. It is public at https://lucylu.org/words/, and the raw data is at https://lucylu.org/words/words.json.

Claude, Codex, Gemini or a person can add to it. **`words.json` is the only file to edit.** The page reads it as is, and the tallies (total, this month, by contributor) are worked out from it, so there are no counts to update by hand.

## Adding a word

1. Check the word isn't already in `words.json` (case doesn't matter). If it is, improve that entry instead of adding a second one.
2. Add one object to the `words` array, with these fields:

| Field | Required | What goes in it |
| --- | --- | --- |
| `word` | yes | The headword, lowercase unless it's a proper noun. |
| `pos` | yes | Part of speech: `noun`, `verb`, `adjective`, `adverb`, `phrase`, ... For more than one, use `"noun, verb"`. |
| `pronunciation` | no | Plain respelling, capitals for stress: `PROH-drohm`. No IPA needed. |
| `definition` | yes | One or two plain sentences **in your own words**. Do not paste dictionary text. If there are two common senses, give the common one first. |
| `example` | no | One short sentence of your own using the word. |
| `etymology` | no | One sentence on where it comes from. Leave it empty rather than guess. |
| `synonyms` | yes | Array of strings, closest first. Use `[]` if there honestly are none. |
| `antonyms` | yes | Array of strings. Use `[]` if there are none; don't force weak ones. |
| `familiarity` | yes | `"new"` (never seen it), `"seen rarely"` (knew of it, never really had it) or `"newly appreciated"` (knew it, but it newly caught her ear). |
| `note` | no | Lucy's own remark, only if she said one. |
| `seen_in` | no | Where she came across it (a book, article, show), only if she said. |
| `added` | yes | When she met it: `YYYY-MM-DD`, or `YYYY-MM` / `YYYY` if that is all that is known. Never invent a day. |
| `added_by` | yes | Who came across the word. Usually `"Lucy"`. |
| `written_by` | yes | Who wrote the entry: `"Claude"`, `"Codex"`, `"Gemini"` or `"Lucy"`. This is what the contributor tally counts. |

3. Run the checker from the repo root. It validates every entry, catches duplicates and sorts the list (newest first, then A to Z), so you don't need to place the entry yourself:

```sh
python tools/words-check.py --fix
```

4. Commit with a message like `Words: add qualm, prodrome`. Lucy publishes by pushing to `main` (GitHub Pages); open a pull request instead if you are not sure.

## Don'ts

- Don't edit `index.html` just to add a word.
- Don't invent where Lucy saw a word or what she thought of it; leave `seen_in` and `note` empty.
- Keep it plain and public-friendly: this is a page on her professional site.
