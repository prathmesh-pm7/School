# School

[Open School](https://schoolbyprathmesh.vercel.app/) · [Build the C++ programs](#build-the-console-programs) · [Run the tests](#verification)

I built a student directory and a library catalog in C++, then explored what changes when the two share data. In the browser version, every new loan connects a book to a student and a due date.

[![School browser workspace](https://raw.githubusercontent.com/prathmesh-pm7/prathmesh.dev/main/about-me/images/school-manager-preview.jpg)](https://schoolbyprathmesh.vercel.app/)

## Try a checkout and return

Use fictional records only. The demo saves data in this browser and has no authentication or shared database. Do not enter real student names, contacts, or other personal information.

1. Open **Students** and add a fictional student or choose an existing record.
2. In **Library**, issue an available book to that student and choose a due date.
3. Check **Overview** for overdue loans, loans due today, and loans due in the next seven calendar days. Tap a count to open the filtered catalog, or use the quick lookup to find students and books. Follow a student’s loan count to find their books.
4. In Library, select a filter (for example Overdue) and use **Export loans** to download a fictional loan register; it includes matching active loans across every page, not contact numbers. The CSV is generated locally and works offline.
5. Try removing the student while the book is out. The app blocks the deletion until you return the book.

## Two implementations

| | Browser demo | C++ console |
| --- | --- | --- |
| Entry point | [Web app](web/index.html) | [Students.cpp](Students.cpp) and [Library.cpp](Library.cpp) |
| Records | Search, filter and edit students and books | List, search and edit records by unique ID |
| Loans | Borrower, due date and overdue status | Issue, return and availability |
| Storage | Browser local storage | Local text files |

The browser app runs independently of the C++ programs. Older browser records keep their original data. Previously issued books with missing loan details show an unknown borrower and no recorded due date until returned.

## Browser demo — run locally

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory web
```

Open [localhost:8000](http://localhost:8000/). Use the same browser and address to revisit saved records. Current browsers with Web Locks serialize same-origin saves, refresh idle tabs when another tab changes records, and refuse stale open forms or confirmations rather than losing data. Close a stale form and reopen it with the latest records; unsaved inputs remain visible until you close it. Older browsers without Web Locks remain readable but cannot save. Close/reload tabs and installed app windows running old releases before editing after an update, because older releases do not use the new write lock.

## Build the console programs

Requires a C++17 compiler (for example, g++ from MinGW on Windows).

The two source files are separate programs, each with its own entry point. Build them separately:

```bash
g++ -std=c++17 -Wall -Wextra Students.cpp -o students
g++ -std=c++17 -Wall -Wextra Library.cpp -o library
```

Linux/macOS: run `./students` or `./library`.

Windows: run `students.exe` or `library.exe` from Command Prompt/PowerShell (PowerShell uses `./students.exe`).

The console programs store data as quoted text in `students.txt` and `books.txt` in your working directory. These files and empty `.lock` files are ignored by Git. A single OS-held session lock per record file prevents concurrent writers; locks release even after a crash. Do not delete lock files or edit the record files from another program while a session is open. Immediately before committing, the console verifies the still-held lock identity and exact original record bytes; if a completed external edit is detected, it refuses to save until you reopen. A process controlling the same OS account or directory can still race non-cooperating file access. Existing supported record files remain readable; files exceeding 1,000 records, 1,000,000 bytes or 1,024 bytes per row are refused without overwriting their contents. Delete only your own local demo files if you want to restore initial sample records.

## Security boundaries

- The public browser demo does not send records to a server. The deployed security policy blocks third-party scripts, network requests, form submission, and embedding; camera, microphone, location, payment, and USB access are disabled. Displayed record values are rendered as text. Stored data is validated and bounded to prevent malformed or oversized records from being loaded or overwriting valid records.
- Browser storage is **not encrypted or authenticated**. Anyone with access to this browser profile may be able to inspect or alter its data. Signing in with Google would not protect records stored in localStorage. The current demo has no shared database or privileged server operations, so there is no genuine server-side admin role. A real school deployment would require a protected backend, database access controls, and verified owner authorization; do not use the demo with real students.
- Run the C++ programs in a trusted, private working directory with appropriate operating-system file permissions. They reject linked (including hard-linked and Windows reparse-point) or non-regular opened record and lock handles, create output staging exclusively and do not follow pre-existing staging paths, and reject control characters in text. The working directory must be trusted and access restricted to the owner; this is not protection against an attacker already controlling the same OS account or directory. On Unix-like systems newly saved files are owner-readable/writable only; on Windows use a directory with appropriate account ACLs. Neither local console program provides account-level access control or encryption.

## Verification

Run the native smoke test with Bash and g++, and the data model checks with Node.js.

```sh
bash tests/smoke.sh
python3 tests/native-integrity.py
node --test tests/model.test.mjs
```

The [model tests](tests/model.test.mjs) cover duplicate records, loan rules, overdue dates and storage upgrades. The [browser test](tests/browser.mjs) starts its own local server and exercises the interface in Chromium.

```sh
npm install --no-save --no-package-lock playwright@1.66.1
npx playwright install chromium
node tests/browser.mjs
node tests/release-browser.mjs
node tests/daily-browser.mjs
node tests/concurrency-browser.mjs
```

GitHub Actions runs the native C++ workflow, JavaScript model tests and Chromium browser checks.

## Author

Prathmesh Masurkar — [GitHub](https://github.com/prathmesh-pm7)

## Privacy, terms and app readiness

- [Privacy policy](https://schoolbyprathmesh.vercel.app/privacy.html)
- [Terms & conditions](https://schoolbyprathmesh.vercel.app/terms.html)

Open online once, wait for “Ready offline”, and use your browser’s Install app or Add to Home Screen option. The offline cache contains only public app files. The site keeps its existing local-storage data in the same browser profile.

This is a web release, not an Android store release. Before any store submission, validate the packaged Android build on devices, app-specific Data safety declarations, current target SDK/signing and developer account requirements, store content/ratings and the current privacy/terms language. Confirm minimum functionality under [Google Play’s policies](https://support.google.com/googleplay/android-developer/answer/18977446). Review privacy disclosures against actual hosting settings; no Play Store approval is implied.


### Long-running fictional school simulation

Run `node tests/year-model.mjs` for the deterministic eight-year school ledger simulation (2,922 days, school-week and holiday closures, morning overdue reconciliation, midday search/checkout, and weekly reloads). It uses synthetic records only, checks roster turnover and safe deletion, and never connects to a live database. Run `node tests/year-browser.mjs` with Playwright Chromium installed for the 320/390/1366 px browser test using the year-eight fixture.

The directory and catalog show 20 records per page, with results counted before pagination. The checkout dialog supports narrowing available books and borrowers by name or ID without loading real student data. Storage remains browser-local and capped at 1,000 students and 1,000 books; this remains a learning/demo app rather than an institutional student-record system.

Run `node tests/followup-four-year.mjs` to carry the exact year-eight fixture and pending returns into another four-year simulated cycle. When the fictional catalog reaches 1,000 copies, the simulation explicitly retires checked-in obsolete copies before acquiring replacements; it never clears live data or bypasses record limits.
