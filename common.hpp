#pragma once
#include <charconv>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <string>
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
        value.find_first_not_of(" \t") != std::string::npos;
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
template<class Write>
bool save(const std::filesystem::path& target, Write write) {
    // Write beside the destination, then replace it to avoid partially written data.
    std::filesystem::path temp = target;
    temp += ".tmp";
    {
        std::ofstream out(temp, std::ios::trunc);
        if (!out) return false;
        write(out);
        out.flush();
        if (!out) { std::error_code ec; std::filesystem::remove(temp, ec); return false; }
    }
    std::error_code ec;
    std::filesystem::rename(temp, target, ec);
    if (ec) { std::filesystem::remove(temp, ec); return false; }
    return true;
}
}
