# School Manager

[Open the browser demo](https://school-manager-two-kohl.vercel.app/) · [Build the C++ programs](#build-the-console-programs) · [Run the tests](#verification)

I built a student directory and a library catalog in C++, then explored what changes when the two share data. In the browser version, every new loan connects a book to a student and a due date.

[![School Manager browser workspace](https://raw.githubusercontent.com/prathmesh-pm7/About-me/main/about-me/images/school-manager-preview.jpg)](https://school-manager-two-kohl.vercel.app/)

## Try a checkout and return

Use fictional records only. The demo saves data in this browser and has no authentication or shared database.

1. Open **Students** and add a fictional student or choose an existing record.
2. In **Library**, issue an available book to that student and choose a due date.
3. Check **Overview** for the loan in due-date order. Follow the student’s loan count to find their books.
4. Try removing the student while the book is out. The app blocks the deletion until you return the book.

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

Open [localhost:8000](http://localhost:8000/). Use the same browser and address to revisit saved records.

## Build the console programs

Requires a C++17 compiler (for example, g++ from MinGW on Windows).

The two source files are separate programs, each with its own entry point. Build them separately:

```bash
g++ -std=c++17 -Wall -Wextra Students.cpp -o students
g++ -std=c++17 -Wall -Wextra Library.cpp -o library
```

Linux/macOS: run `./students` or `./library`.

Windows: run `students.exe` or `library.exe` from Command Prompt/PowerShell (PowerShell uses `./students.exe`).

The console programs store data as quoted text in `students.txt` and `books.txt` in your working directory. These files are ignored by Git. Delete only your own local demo files if you want to restore initial sample records.

## Verification

Run the native smoke test with Bash and g++, and the data model checks with Node.js.

```sh
bash tests/smoke.sh
node --test tests/model.test.mjs
```

The [model tests](tests/model.test.mjs) cover duplicate records, loan rules, overdue dates and storage upgrades. The [browser test](tests/browser.mjs) starts its own local server and exercises the interface in Chromium.

```sh
npm install --no-save --no-package-lock playwright@1.66.1
npx playwright install chromium
node tests/browser.mjs
```

GitHub Actions runs the native C++ workflow, JavaScript model tests and Chromium browser checks.

## Author

Prathmesh Masurkar — [GitHub](https://github.com/prathmesh-pm7)
