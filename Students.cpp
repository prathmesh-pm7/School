#include "common.hpp"
#include <iomanip>
#include <map>
#include <stdexcept>
#include <sstream>

struct Student {
    std::string name;
    int rollNo{};
    char section{};
    std::string phoneNumber;
};
class Students {
    std::map<std::string, Student> records;
    std::filesystem::path file = "students.txt";
    school::RecordSession session{file};
    std::optional<std::string> expectedContents;
public:
    Students() {
        const auto saved=school::readRecordFile(file);
        expectedContents=saved;
        if (!saved) {
            records.emplace("s1", Student{"Demo Student",1,'A',""});
            return;
        }
        std::istringstream in(*saved);
        std::string row;
        while (std::getline(in,row)) {
            if(row.size()>school::maxRowBytes||records.size()>=school::maxRecords)throw std::runtime_error("Saved student record limit exceeded.");
            std::istringstream record(row);
            std::string id, name, phone;
            int roll;
            char section;
            if (!(record >> std::quoted(id) >> std::quoted(name) >> roll >> section >> std::quoted(phone))
                || (record >> std::ws, !record.eof()))
                throw std::runtime_error("Invalid students.txt format.");
            for(const auto& [key,s]:records)
                if(s.rollNo==roll&&s.section==section)
                    throw std::runtime_error("Duplicate saved roll number.");
            if (!school::id(id) || !school::text(name) || roll <= 0 ||
                section<'A' || section>'Z' || !school::phone(phone) ||
                !records.emplace(id, Student{name,roll,section,phone}).second)
                throw std::runtime_error("Invalid saved student record.");
        }
        if (!in.eof()) throw std::runtime_error("Invalid students.txt format.");
    }
    bool commit(const std::map<std::string, Student>& next) {
        if (!school::save(file,session,expectedContents,[&](std::ostream& out){
            for (const auto& [id,s] : next)
                out << std::quoted(id) << ' ' << std::quoted(s.name) << ' '
                    << s.rollNo << ' ' << s.section << ' ' << std::quoted(s.phoneNumber) << '\n';
        })) { std::cout << "Could not save; no changes made. Records may have changed or the session is unsafe. Close and reopen.\n"; return false; }
        records=next; return true;
    }
    void display(const std::string& id, const Student& s) const {
        std::cout << "ID: " << id << " | Student: " << s.name << " | Roll No: "
                  << s.rollNo << " | Section: " << s.section << " | Phone: "
                  << (s.phoneNumber.empty() ? "-" : s.phoneNumber) << '\n';
    }
    void list() const { if(records.empty()) std::cout<<"No students.\n";
        for(const auto& [id,s]:records) display(id,s); }
    void find(const std::string& id) const {
        auto it=records.find(id);
        if(it==records.end()) std::cout<<"Student not found!\n";
        else display(it->first,it->second);
    }
    void upsert(bool editing) {
        if(!editing&&records.size()>=school::maxRecords){std::cout<<"Demo student record limit reached.\n";return;}
        std::string id,name,roll,section,phone; int rollNo{};
        if(!school::line("Student ID: ",id)) return;
        if(!school::id(id)) {std::cout<<"Invalid ID.\n"; return;}
        if(records.count(id)!=static_cast<std::size_t>(editing)) {
            std::cout<<(editing?"Student not found!\n":"Student ID already exists.\n"); return;
        }
        if(!school::line("Name: ",name)||!school::line("Roll number: ",roll)||
           !school::line("Section (A-Z): ",section)||!school::line("Phone (optional): ",phone)) return;
        if(!school::text(name)||!school::positive(roll,rollNo)||section.size()!=1||
            section[0]<'A'||section[0]>'Z'||!school::phone(phone)) {
            std::cout<<"Invalid student details.\n"; return;
        }
        for(const auto& [key,s]:records) if(key!=id&&s.rollNo==rollNo&&s.section==section[0]){
            std::cout<<"Roll number already used in this section.\n";return;
        }
        auto next=records; next[id]={name,rollNo,section[0],phone};
        if(commit(next)) std::cout<<"Student saved.\n";
    }
    void remove(const std::string& id) {
        auto next=records;
        if(!next.erase(id)) {std::cout<<"Student not found!\n";return;}
        if(commit(next)) std::cout<<"Student deleted.\n";
    }
};
int main() {
    try {
        Students students;
        std::string choice,id;
        while(school::line("\nStudents: 1 List | 2 Search | 3 Add | 4 Edit | 5 Delete | 0 Exit\n> ",choice)) {
            if(choice=="0") break;
            if(choice=="1") students.list();
            else if(choice=="2"||choice=="5") {
                if(!school::line("Student ID: ",id)) break;
                if(choice=="2") students.find(id); else students.remove(id);
            } else if(choice=="3"||choice=="4") students.upsert(choice=="4");
            else std::cout<<"Invalid menu choice.\n";
        }
    } catch(const std::exception& error){std::cerr<<error.what()<<'\n';return 1;}
}
