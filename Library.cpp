#include "common.hpp"
#include <iomanip>
#include <map>
#include <stdexcept>
#include <sstream>

struct Book { int id{}; std::string title, author; bool issued{}; };
class Library {
    std::map<int,Book> books;
    std::filesystem::path file="books.txt";
    school::RecordSession session{file};
    std::optional<std::string> expectedContents;
public:
    Library() {
        const auto saved=school::readRecordFile(file);
        expectedContents=saved;
        if(!saved) {
            books={{1,{1,"The Great Gatsby","F. Scott Fitzgerald",false}},
              {2,{2,"1984","George Orwell",false}},
              {3,{3,"To Kill a Mockingbird","Harper Lee",false}},
              {4,{4,"Pride and Prejudice","Jane Austen",false}}};return;
        }
        std::istringstream in(*saved);
        std::string row;
        while(std::getline(in,row)) {
            if(row.size()>school::maxRowBytes||books.size()>=school::maxRecords)throw std::runtime_error("Saved book record limit exceeded.");
            std::istringstream record(row);
            Book b;int issued;
            if(!(record>>b.id>>std::quoted(b.title)>>std::quoted(b.author)>>issued)
                || (record >> std::ws, !record.eof()))
                throw std::runtime_error("Invalid books.txt format.");
            if(b.id<=0||!school::text(b.title)||!school::text(b.author)||(issued!=0&&issued!=1))
                throw std::runtime_error("Invalid saved book record.");
            b.issued=issued==1;
            if(!books.emplace(b.id,b).second) throw std::runtime_error("Duplicate book ID.");
        }
        if(!in.eof()) throw std::runtime_error("Invalid books.txt format.");
    }
    bool commit(const std::map<int,Book>& next) {
        if(!school::save(file,session,expectedContents,[&](std::ostream& out){
            for(const auto& [id,b]:next) out<<id<<' '<<std::quoted(b.title)<<' '
              <<std::quoted(b.author)<<' '<<b.issued<<'\n';
        })) {std::cout<<"Could not save; no changes made. Records may have changed or the session is unsafe. Close and reopen.\n";return false;}
        books=next;return true;
    }
    void display(const Book& b) const {
        std::cout<<"ID: "<<b.id<<" | Title: "<<b.title<<" | Author: "<<b.author
          <<" | Available: "<<(b.issued?"No":"Yes")<<'\n';
    }
    void list() const {if(books.empty()) std::cout<<"No books.\n";
        for(const auto& [id,b]:books)display(b);}
    void searchBook(int id) const {
        auto it=books.find(id);if(it==books.end()) std::cout<<"Book not found!\n";else display(it->second);
    }
    void upsert(int id,bool editing) {
        if(books.count(id)!=static_cast<std::size_t>(editing)){
            std::cout<<(editing?"Book not found!\n":"Book ID already exists.\n");return;}
        if(!editing&&books.size()>=school::maxRecords){std::cout<<"Demo book record limit reached.\n";return;}
        std::string title,author;
        if(!school::line("Title: ",title)||!school::line("Author: ",author))return;
        if(!school::text(title)||!school::text(author)){std::cout<<"Invalid book details.\n";return;}
        auto next=books;
        next[id]={id,title,author,editing&&books.at(id).issued};
        if(commit(next)) std::cout<<"Book saved.\n";
    }
    void change(int id,bool issue) {
        auto it=books.find(id);
        if(it==books.end()){std::cout<<"Book not found!\n";return;}
        if(it->second.issued==issue){std::cout<<(issue?"Already issued.\n":"Already available.\n");return;}
        auto next=books;next.at(id).issued=issue;
        if(commit(next)) std::cout<<(issue?"Book issued.\n":"Book returned.\n");
    }
    void remove(int id) {
        auto it=books.find(id);
        if(it==books.end()){std::cout<<"Book not found!\n";return;}
        if(it->second.issued){std::cout<<"Return the book before deleting.\n";return;}
        auto next=books;next.erase(id);
        if(commit(next))std::cout<<"Book deleted.\n";
    }
};
int main() {
    try {
        Library lib;std::string choice,input;int id{};
        while(school::line("\nLibrary: 1 List | 2 Search | 3 Add | 4 Edit | 5 Issue | 6 Return | 7 Delete | 0 Exit\n> ",choice)) {
            if(choice=="0")break;
            if(choice=="1"){lib.list();continue;}
            if(choice!="2"&&choice!="3"&&choice!="4"&&choice!="5"&&choice!="6"&&choice!="7"){
                std::cout<<"Invalid menu choice.\n";continue;}
            if(!school::line("Book ID: ",input))break;
            if(!school::positive(input,id)){std::cout<<"Invalid ID.\n";continue;}
            if(choice=="2")lib.searchBook(id);
            else if(choice=="3"||choice=="4")lib.upsert(id,choice=="4");
            else if(choice=="5"||choice=="6")lib.change(id,choice=="5");
            else lib.remove(id);
        }
    } catch(const std::exception& error){std::cerr<<error.what()<<'\n';return 1;}
}
