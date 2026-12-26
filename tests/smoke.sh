#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
g++ -std=c++17 -Wall -Wextra -Werror -pedantic "$root/Students.cpp" -o "$tmp/students"
g++ -std=c++17 -Wall -Wextra -Werror -pedantic "$root/Library.cpp" -o "$tmp/library"
cd "$tmp"
printf '3\ns2\nSample Learner\n2\nB\n\n3\ns2\n3\ns3\nDuplicate roll\n2\nB\n\n4\ns2\nUpdated Learner\n3\nB\n\n2\ns2\n0\n' | ./students >students.log
grep -q 'Student saved.' students.log
grep -q 'Student ID already exists.' students.log
grep -q 'Roll number already used' students.log
grep -q 'Updated Learner' students.log
printf '2\ns2\n5\ns2\n2\ns2\n0\n' | ./students >restart.log
grep -q 'Updated Learner' restart.log
grep -q 'Student deleted.' restart.log
grep -q 'Student not found!' restart.log
printf '3\n5\nSample Book\nDemo Author\n5\n5\n5\n5\n7\n5\n2\n5\n0\n' | ./library >library.log
grep -q 'Book saved.' library.log
grep -q 'Book issued.' library.log
grep -q 'Already issued.' library.log
grep -q 'Return the book before deleting.' library.log
grep -q 'Available: No' library.log
printf '2\n5\n6\n5\n4\n5\nUpdated Book\nDemo Author\n2\n5\n7\n5\n2\n5\n0\n' | ./library >restart-book.log
grep -q 'Sample Book' restart-book.log
grep -q 'Book returned.' restart-book.log
grep -q 'Updated Book' restart-book.log
grep -q 'Book deleted.' restart-book.log
grep -q 'Book not found!' restart-book.log
echo 'C++ student and library workflow checks passed.'
