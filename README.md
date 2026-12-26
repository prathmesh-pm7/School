# School Manager

A diploma Computer Engineering learning project with two separate implementations: native C++ console programs and a browser-based school administration demo. The web app adds student-linked borrowing and due dates; it is not a compilation or server wrapper of the C++ code.

## Live demo

https://school-manager-two-kohl.vercel.app/

## Browser workspace

- **Overview:** current student, catalog, checked-out and overdue counts; active loans ordered by due date; direct actions for adding students, adding books and issuing a book.
- **Students:** searchable directory, section and borrowing-status filters, validated add/edit/delete actions, and links from student loan counts to the relevant library records.
- **Library:** searchable catalog, status and borrower filters, checked-out and overdue indicators, book records and validated circulation. Select an existing student and a due date before issuing a book. Return it before deleting the book or removing its student.
- **Persistence:** browser-local storage preserves records across reloads. The original release's existing records migrate without losing student or book data; old issued books retain an unknown borrower and unrecorded due date until returned.
- **Responsive and accessible:** keyboard-friendly navigation, dialogs, understandable empty states and validation feedback.

This is a fictional-data learning demo. Do not store real student data or contact information. It has no shared backend, authentication or production school database.

## Native C++ features

Separate student and library console programs implement list/search, add/edit/delete, unique IDs, file persistence and input validation. The native library tracks availability and issue/return; student-linked loan dates are an additional feature of the web implementation.

## Native C++ — build and run

Requires a C++17 compiler (for example, g++ from MinGW on Windows).

The two source files are separate programs, each with its own entry point. Build them separately:

```bash
g++ -std=c++17 -Wall -Wextra Students.cpp -o students
g++ -std=c++17 -Wall -Wextra Library.cpp -o library
```

Linux/macOS: run `./students` or `./library`.

Windows: run `students.exe` or `library.exe` from Command Prompt/PowerShell (PowerShell uses `./students.exe`).

The console programs store data as quoted text in `students.txt` and `books.txt` in your working directory. These files are ignored by Git. Delete only your own local demo files if you want to restore initial sample records.

## Browser demo — run locally

```bash
python -m http.server 8000 --directory web
```

Open http://localhost:8000/. No application dependencies or backend are required. The browser implementation uses localStorage, separate from the native C++ files, and isn't a C++ server.

## Verification

```bash
bash tests/smoke.sh
node --test tests/model.test.mjs
npm install --no-save --no-package-lock playwright@1.66.1
npx playwright install chromium
node tests/browser.mjs
```

GitHub Actions runs the native C++ workflow, JavaScript model tests and Chromium browser checks.

## Author

Prathmesh Masurkar — [GitHub](https://github.com/prathmesh-pm7)
