# How valve records are made

Every number in `data/tubes/*.json` that did not come from the original hand-made records was read from a
maker's data sheet by this pipeline, and each record keeps the sheet's own lines (`quotes`) that carry it.

1. **Fetch.** A script saves each sheet (PDF) with its URL and the date, two seconds apart, after reading the
   site's robots file and terms. The saved sheets are third-party documents and are not in this repository:
   every record names its source URL, so anyone can fetch the same sheet.
2. **OCR.** Scanned sheets with no usable text layer are read with Apple Vision (`ocr.swift`, built to
   `bin/ocr`; `ocr-sheets.sh <dir>` does the first four pages, later pages the same way when needed). The OCR
   text is kept as it comes, noise included: quotes are checked against it, not against a cleaned copy.
3. **Read.** A reader agent writes one staged record per valve, and for every value a quote: the sheet's line,
   copied exactly, with the field it supports (`for`). A value the OCR missed but the page image shows is
   marked `read` with the image it came from ("by eye": read off the image, by the agent).
4. **Check.** `checkquotes.py <dirs>` finds every quote in its saved sheet (folding only whitespace, dashes and
   dot leaders) and warns when a value is not in the quote that covers it.
5. **Import.** `import_tubes.py <repo> [--redo] <dirs>` writes `data/tubes`. It keeps a number only when a quote
   that is found in its sheet (or marked by eye) covers its field and contains it. It rebuilds bias that is
   printed as a cathode resistor or grid supply (see its docstring), leaves out cut-off criteria, reads how the
   sheet rates its power (full swing, U.P.O. at 5 % second harmonic, or German total distortion) from the
   quoted line, marks the American "typical operation" rows `graphical` (worked out on the plate curves through
   the zero-signal point, so the bench rates them the same way; German total-distortion rows were measured), and
   never overwrites the hand-made records.
6. **Supplements.** `supplements.json` holds the editor's corrections, each with its reason: lines the reader
   missed, copied verbatim from the saved sheet (and checked like any quote), a reading the physics rules out,
   and the `fit_note` of a valve whose model stays outside the site's error bands.
7. **Fit.** `node tools/build.js` fits each valve's model to its rows marked `fit` and reports the rows held out.

## What a status says

Every design and valve record carries how it was read, and `read`, the day of the last reading:

- `to_check`: read once from its source, by an AI.
- `read_twice`: a fresh AI reader has compared every value and statement with the source a second time, and what it
  found is put right in the record.
- `checked`: a person has compared the record with its source. Only a person's word sets this, never an agent's.

`readings.json` here is the log of those later readings: the day, who read, how many errors were planted in the readers'
copies and how many of them came back. The build takes `read_twice` or `checked` only from a record in the log, so a new
or rewritten record starts at `to_check`.

A part is `checked` when its facts come from the maker's own data and not from the designs that use it (the page says
"maker's data"), a module when its sources have been read ("sources read").
