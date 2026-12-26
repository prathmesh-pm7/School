# School Manager

A diploma Computer Engineering learning project covering C++ classes, maps and file-backed record management, plus a lightweight and independently implemented browser demo. Both provide real student and library workflows rather than a static mockup.

## Live demo

https://school-manager-two-kohl.vercel.app/

## Features

- Students: list, search by ID, add, edit and delete. Unique student IDs and roll numbers within each section are validated.
- Library: list, search by ID, add, edit, issue, return and delete books. Issued books cannot be deleted until returned.
- Native C++: file-backed persistence, validated input and separate console menus.
- Browser demo: searchable tables, responsive controls and local browser persistence. It starts with fictional sample data and provides a reset action. Do not enter real student information; it is a learning demo, not a secure school database.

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
