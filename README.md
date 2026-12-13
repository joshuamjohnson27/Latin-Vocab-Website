# Dartmouth Latin Vocabulary Tool (DLVT)

A small static website for students: pick stages and lists, then study with
**Flashcards** or **Learn** (multiple choice first, then typed answers; missed
words come back until each word is answered right twice). Progress is saved in
the student's own browser. No logins, no server, no cost.

Files:

| File | What it is |
| --- | --- |
| `index.html`, `app.js`, `styles.css` | The website. No need to edit. |
| `config.js` | Settings: site title, link to the live sheet, round size. |
| `vocab.csv` | A saved copy of the vocabulary, used if the live sheet can't be reached. |

## 1. Put the vocabulary sheet in Google Sheets

1. Upload `Latin Master Sheet (cleaned).xlsx` to Google Drive and open it with
   Google Sheets (File > Save as Google Sheets).
2. Teachers edit the **Vocab** tab from now on. Follow the "How to Add Words"
   tab: one word per row, don't rename the header row.

## 2. Publish the Vocab tab as CSV

1. In the Google Sheet: **File > Share > Publish to web**.
2. Under *Link*, pick the **Vocab** tab (not "Entire document") and
   **Comma-separated values (.csv)**. Click **Publish**.
3. Copy the link. It looks like
   `https://docs.google.com/spreadsheets/d/e/2PACX-.../pub?gid=...&single=true&output=csv`.
4. Paste it into `config.js` as `sheetCsvUrl: "…"`.

Notes:
- Google refreshes the published copy about every 5 minutes, so a new word
  appears on the site a few minutes after it's typed in.
- Anyone with the CSV link can read the Vocab tab, including the
  **Teacher Notes** column. Keep private notes somewhere else, or move that
  column to another tab.
- If the sheet can't be reached, the site uses the last copy the student's
  browser loaded, then `vocab.csv`.

## 3. Host it for free (GitHub Pages)

1. Put these files in a GitHub repository (public repositories get Pages for free).
2. In the repository: **Settings > Pages > Build and deployment > Deploy from a
   branch**, pick `main` and `/ (root)`, then Save.
3. After a minute the site is live at `https://<user>.github.io/<repo>/`.

Any other static host (Netlify, Cloudflare Pages, a school web server) also
works: upload the five files as they are.

## 4. Link it from Canvas

Add the site URL as a Canvas link (Modules > + > External URL, tick "Load in a
new tab"), or as a link on a Page.

You can link straight to particular stages:

- `https://…/?stages=12` : stage 12 only
- `https://…/?stages=10-14` : stages 10 to 14
- `https://…/?stages=1-5,8&lists=main` : stages 1–5 and 8, main list only
- Add `#learn` or `#cards` at the end to open Learn or Flashcards directly,
  e.g. `https://…/?stages=15#learn`.

List names are the values in the sheet's List column (`main`, `x`,
`numbers (20.1)`).

## How Learn works

- Words are studied in rounds of 7 (change `learnRoundSize` in `config.js`).
- Each word is asked as multiple choice first. Once right, it's asked again as
  a typed answer. Two correct answers in a row = mastered.
- A wrong answer moves the word back a step, and it's asked again later in the
  same round.
- Typed English: any one meaning counts, "to"/"the"/"a" are ignored, and a
  one-letter typo in a longer word is accepted with a spelling note.
- Typed Latin: the headword alone is enough (`gero` for `gerō, gerere, gessī`).
  Macrons are optional unless the student turns that off. Latin has no typo
  allowance, since one letter changes the form.
- Students can choose *Multiple choice only* or *Typed only*, and Latin →
  English, English → Latin, or both.
- Rows with no Latin or no English are skipped. Blank part of speech is fine.

## Updating the saved copy

Now and then, download the Vocab tab (File > Download > CSV) and replace
`vocab.csv`, so the backup stays current.
