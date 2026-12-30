#pragma once
#include <charconv>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <string>
#include <algorithm>
#include <stdexcept>
#include <system_error>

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
inline bool regularOrMissing(const std::filesystem::path& target, bool& exists) {
    std::error_code ec;
    const auto info=std::filesystem::symlink_status(target, ec);
    if(info.type()==std::filesystem::file_type::not_found) { exists=false; return true; }
    if(ec || !std::filesystem::is_regular_file(info)) return false;
    exists=true; return true;
}
inline bool existingRecord(const std::filesystem::path& target) {
    bool exists=false;
    if(!regularOrMissing(target,exists)) throw std::runtime_error("Record path must be a regular file, not a link or directory.");
    return exists;
}
template<class Write>
bool save(const std::filesystem::path& target, Write write) {
    bool exists=false;
    if(!regularOrMissing(target,exists)) return false;
    // Use an exclusive, adjacent staging directory: a pre-existing path (including
    // a symlink) is never opened or overwritten. Run in a trusted working directory.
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
    {
        std::ofstream out(temp, std::ios::trunc);
        if(!out) return false;
        write(out);
        out.close();
        if(!out) return false;
    }
#ifndef _WIN32
    std::filesystem::permissions(temp,std::filesystem::perms::owner_read|std::filesystem::perms::owner_write,std::filesystem::perm_options::replace,ec);
    if(ec) return false;
#endif
    if(!regularOrMissing(target,exists)) return false;
    std::filesystem::rename(temp,target,ec);
    return !ec;
}
}
