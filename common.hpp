#pragma once
#include <charconv>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <string>
#include <algorithm>
#include <stdexcept>
#include <system_error>
#include <optional>
#include <sstream>
#include <array>
#include <utility>
#ifdef _WIN32
#ifndef NOMINMAX
#define NOMINMAX
#endif
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#else
#include <cerrno>
#include <fcntl.h>
#include <sys/file.h>
#include <sys/stat.h>
#include <unistd.h>
#endif

namespace school {
inline bool line(const std::string& prompt, std::string& value) {
    std::cout << prompt;
    return static_cast<bool>(std::getline(std::cin, value));
}
inline bool positive(const std::string& value, int& result) {
    if (value.empty()) return false;
    const char* end = value.data() + value.size();
    auto conversion = std::from_chars(value.data(), end, result);
    return conversion.ec == std::errc{} && conversion.ptr == end && result > 0;
}
inline bool text(const std::string& value, std::size_t max = 100) {
    return !value.empty() && value.size() <= max &&
        value.find_first_not_of(" \t") != std::string::npos &&
        std::none_of(value.begin(), value.end(), [](unsigned char ch){return ch<32 || ch==127;});
}
inline bool id(const std::string& value) {
    return !value.empty() && value.size() <= 24 &&
        value.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_") == std::string::npos;
}
inline bool phone(const std::string& value) {
    return value.empty() || (value.size() <= 24 &&
        value.find_first_not_of("0123456789+ ()-") == std::string::npos &&
        value.find_first_of("0123456789") != std::string::npos);
}
inline constexpr std::size_t maxRecords=1000;
inline constexpr std::size_t maxFileBytes=1'000'000;
inline constexpr std::size_t maxRowBytes=1024;
#ifdef _WIN32
inline bool safeHandle(HANDLE handle) {
    BY_HANDLE_FILE_INFORMATION info{};
    return GetFileType(handle)==FILE_TYPE_DISK && GetFileInformationByHandle(handle,&info) &&
        !(info.dwFileAttributes&(FILE_ATTRIBUTE_DIRECTORY|FILE_ATTRIBUTE_REPARSE_POINT)) &&
        info.nNumberOfLinks==1;
}
#else
inline bool safeHandle(int fd) {
    struct stat info{};
    return fstat(fd,&info)==0 && S_ISREG(info.st_mode) && info.st_nlink==1;
}
#endif
// Keep an OS-held exclusive lock for the entire session. Lock files remain in
// the private working directory; the OS releases the lock even after a crash.
// Never delete a lock file while another process may hold its handle.
class RecordSession {
    std::filesystem::path lockPath;
#ifdef _WIN32
    HANDLE handle=INVALID_HANDLE_VALUE;
#else
    int handle=-1;
#endif
public:
    explicit RecordSession(const std::filesystem::path& target):lockPath(target) {
        lockPath+=".lock";
#ifdef _WIN32
        handle=CreateFileW(lockPath.c_str(),GENERIC_READ|GENERIC_WRITE,0,nullptr,OPEN_ALWAYS,FILE_FLAG_OPEN_REPARSE_POINT,nullptr);
        if(handle==INVALID_HANDLE_VALUE||!safeHandle(handle)) {
            if(handle!=INVALID_HANDLE_VALUE)CloseHandle(handle);
            handle=INVALID_HANDLE_VALUE;
            throw std::runtime_error("Records are already open or the session lock is unsafe. Close the other program and try again.");
        }
#else
        handle=open(lockPath.c_str(),O_CREAT|O_RDWR|O_CLOEXEC|O_NOFOLLOW|O_NONBLOCK,0600);
        if(handle<0||!safeHandle(handle)||flock(handle,LOCK_EX|LOCK_NB)!=0) {
            if(handle>=0)close(handle);
            handle=-1;
            throw std::runtime_error("Records are already open or the session lock is unsafe. Close the other program and try again.");
        }
#endif
    }
    ~RecordSession() {
#ifdef _WIN32
        if(handle!=INVALID_HANDLE_VALUE)CloseHandle(handle);
#else
        if(handle>=0)close(handle);
#endif
    }
    bool stillOwns() const {
#ifdef _WIN32
        // Exclusive share mode prevents normal replacement of the open lock
        // file. Reject delete-pending/reparse/directory/multi-link handles.
        if(handle==INVALID_HANDLE_VALUE||!safeHandle(handle))return false;
        FILE_STANDARD_INFO info{};
        if(!GetFileInformationByHandleEx(handle,FileStandardInfo,&info,sizeof(info))||
            info.DeletePending||info.Directory||info.NumberOfLinks!=1)return false;
        const DWORD attributes=GetFileAttributesW(lockPath.c_str());
        if(attributes==INVALID_FILE_ATTRIBUTES||
           (attributes&(FILE_ATTRIBUTE_REPARSE_POINT|FILE_ATTRIBUTE_DIRECTORY)))return false;
        // Query the current pathname through a metadata-only handle. It
        // requests no data access and permits the original exclusive handle.
        HANDLE current=CreateFileW(lockPath.c_str(),0,FILE_SHARE_READ|FILE_SHARE_WRITE|FILE_SHARE_DELETE,
            nullptr,OPEN_EXISTING,FILE_FLAG_OPEN_REPARSE_POINT,nullptr);
        if(current==INVALID_HANDLE_VALUE)return false;
        BY_HANDLE_FILE_INFORMATION held{},pathInfo{};
        const bool ok=safeHandle(current)&&GetFileInformationByHandle(handle,&held)&&
            GetFileInformationByHandle(current,&pathInfo)&&
            held.dwVolumeSerialNumber==pathInfo.dwVolumeSerialNumber&&
            held.nFileIndexHigh==pathInfo.nFileIndexHigh&&held.nFileIndexLow==pathInfo.nFileIndexLow;
        CloseHandle(current);
        return ok;
#else
        // flock is tied to the open inode, not the filename. If a local
        // process moved the lock path, a second program could lock a
        // different inode; refuse to save in that older session.
        if(handle<0||!safeHandle(handle))return false;
        struct stat held{},current{};
        return fstat(handle,&held)==0&&lstat(lockPath.c_str(),&current)==0&&
            S_ISREG(current.st_mode)&&current.st_nlink==1&&
            held.st_dev==current.st_dev&&held.st_ino==current.st_ino;
#endif
    }
    RecordSession(const RecordSession&)=delete;
    RecordSession& operator=(const RecordSession&)=delete;
};
inline bool regularOrMissing(const std::filesystem::path& target, bool& exists) {
    std::error_code ec;
    const auto info=std::filesystem::symlink_status(target, ec);
    if(info.type()==std::filesystem::file_type::not_found) { exists=false; return true; }
    if(ec || !std::filesystem::is_regular_file(info)) return false;
#ifdef _WIN32
    const DWORD attributes=GetFileAttributesW(target.c_str());
    if(attributes==INVALID_FILE_ATTRIBUTES||(attributes&FILE_ATTRIBUTE_REPARSE_POINT))return false;
#endif
    if(std::filesystem::hard_link_count(target,ec)!=1||ec)return false;
    exists=true;return true;
}
// Open the actual file handle without following links, then validate that
// handle. Do not trust a preceding path lookup. Bound allocation and I/O.
inline std::optional<std::string> readRecordFile(const std::filesystem::path& target) {
    std::string result;
    std::array<char,4096> chunk{};
#ifdef _WIN32
    HANDLE fd=CreateFileW(target.c_str(),GENERIC_READ,FILE_SHARE_READ,nullptr,OPEN_EXISTING,
        FILE_FLAG_OPEN_REPARSE_POINT|FILE_FLAG_SEQUENTIAL_SCAN,nullptr);
    if(fd==INVALID_HANDLE_VALUE) {
        if(GetLastError()==ERROR_FILE_NOT_FOUND)return std::nullopt;
        throw std::runtime_error("Cannot read record file.");
    }
    struct Close { HANDLE fd; ~Close(){CloseHandle(fd);} } closeFd{fd};
    if(!safeHandle(fd))throw std::runtime_error("Record path must be a regular file, not a link or directory.");
    LARGE_INTEGER size{};
    if(!GetFileSizeEx(fd,&size)||size.QuadPart<0||static_cast<unsigned long long>(size.QuadPart)>maxFileBytes)
        throw std::runtime_error("Saved record file exceeds the demo size limit.");
    while(true){
        DWORD readBytes=0;
        if(!ReadFile(fd,chunk.data(),static_cast<DWORD>(chunk.size()),&readBytes,nullptr))
            throw std::runtime_error("Cannot read record file.");
        if(!readBytes)break;
        if(result.size()+readBytes>maxFileBytes)throw std::runtime_error("Saved record file exceeds the demo size limit.");
        result.append(chunk.data(),readBytes);
    }
#else
    const int fd=open(target.c_str(),O_RDONLY|O_CLOEXEC|O_NOFOLLOW|O_NONBLOCK);
    if(fd<0){
        if(errno==ENOENT)return std::nullopt;
        throw std::runtime_error("Record path must be a regular file, not a link or directory.");
    }
    struct Close { int fd; ~Close(){close(fd);} } closeFd{fd};
    if(!safeHandle(fd))throw std::runtime_error("Record path must be a regular file, not a link or directory.");
    struct stat info{};
    if(fstat(fd,&info)!=0||info.st_size<0||static_cast<unsigned long long>(info.st_size)>maxFileBytes)
        throw std::runtime_error("Saved record file exceeds the demo size limit.");
    while(true){
        const auto n=read(fd,chunk.data(),chunk.size());
        if(n<0&&errno==EINTR)continue;
        if(n<0)throw std::runtime_error("Cannot read record file.");
        if(n==0)break;
        const auto bytes=static_cast<std::size_t>(n);
        if(result.size()+bytes>maxFileBytes)throw std::runtime_error("Saved record file exceeds the demo size limit.");
        result.append(chunk.data(),bytes);
    }
#endif
    return result;
}
inline bool writeExclusive(const std::filesystem::path& target,const std::string& contents) {
#ifdef _WIN32
    HANDLE fd=CreateFileW(target.c_str(),GENERIC_WRITE,0,nullptr,CREATE_NEW,FILE_FLAG_OPEN_REPARSE_POINT,nullptr);
    if(fd==INVALID_HANDLE_VALUE)return false;
    bool ok=safeHandle(fd);
    DWORD length=0;
    if(ok)ok=WriteFile(fd,contents.data(),static_cast<DWORD>(contents.size()),&length,nullptr)!=0&&length==contents.size();
    if(ok)ok=FlushFileBuffers(fd)!=0;
    if(!CloseHandle(fd))ok=false;
    return ok;
#else
    const int fd=open(target.c_str(),O_WRONLY|O_CREAT|O_EXCL|O_CLOEXEC|O_NOFOLLOW,0600);
    if(fd<0)return false;
    bool ok=safeHandle(fd);
    std::size_t total=0;
    while(ok&&total<contents.size()){
        const auto n=write(fd,contents.data()+total,contents.size()-total);
        if(n<0&&errno==EINTR)continue;
        if(n<=0){ok=false;break;}
        total+=static_cast<std::size_t>(n);
    }
    if(ok)ok=fsync(fd)==0;
    if(close(fd)!=0)ok=false;
    return ok;
#endif
}
template<class Write>
bool save(const std::filesystem::path& target,const RecordSession& session,
          std::optional<std::string>& expectedContents,Write write) {
    auto unchanged=[&](){
        if(!session.stillOwns())return false;
        try{return readRecordFile(target)==expectedContents;}catch(const std::exception&){return false;}
    };
    bool exists=false;
    if(!unchanged()||!regularOrMissing(target,exists)) return false;
    std::ostringstream serialized;
    write(serialized);
    if(!serialized)return false;
    auto contents=serialized.str();
    if(contents.size()>maxFileBytes)return false;
    // Use an exclusive adjacent staging directory in the trusted working
    // directory and create its output file exclusively without following links.
    auto staging=target;
    staging += ".tmpdir";
    std::error_code ec;
    if(!std::filesystem::create_directory(staging,ec) || ec) return false;
    const auto temp=staging/"record";
    struct Cleanup {
        const std::filesystem::path& file;
        const std::filesystem::path& directory;
        ~Cleanup() { std::error_code e; std::filesystem::remove(file,e); std::filesystem::remove(directory,e); }
    } cleanup{temp,staging};
#ifndef _WIN32
    std::filesystem::permissions(staging,std::filesystem::perms::owner_all,std::filesystem::perm_options::replace,ec);
    if(ec) return false;
#endif
    if(!writeExclusive(temp,contents))return false;
    // Re-read exact bytes and held lock identity just before replacement.
    // This detects completed external edits; another process controlling the
    // same OS account/directory can still race a non-cooperating writer.
    if(!unchanged()||!regularOrMissing(target,exists))return false;
#ifdef _WIN32
    if(!MoveFileExW(temp.c_str(),target.c_str(),MOVEFILE_REPLACE_EXISTING|MOVEFILE_WRITE_THROUGH))return false;
#else
    std::filesystem::rename(temp,target,ec);
    if(ec)return false;
#endif
    expectedContents=std::move(contents);
    return true;
}
}
