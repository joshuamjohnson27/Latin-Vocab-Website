// ---------------------------------------------------------------
// Site settings. This is the only file a teacher needs to edit.
// ---------------------------------------------------------------
window.LATIN_CONFIG = {
  // Title shown at the top of every page.
  siteTitle: "Dartmouth Latin Vocabulary Tool (DLVT)",

  // Link to the live vocabulary sheet, as CSV.
  // In Google Sheets: File > Share > Publish to web > choose the "Vocab" tab
  // and "Comma-separated values (.csv)" > Publish, then paste the link here.
  // Leave it empty ("") to use the copy saved with the website (vocab.csv).
  sheetCsvUrl: "",

  // Copy of the vocabulary saved with the website. Used when the sheet link
  // is empty or cannot be reached.
  fallbackCsvUrl: "vocab.csv",

  // How many words appear in each round of Learn.
  learnRoundSize: 7
};
