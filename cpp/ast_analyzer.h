#pragma once

#include <string>
#include <vector>
#include <optional>

struct VariableInfo {
    std::string name;
    std::string type;
    unsigned line;
    bool initialized = false;
};

struct FunctionInfo {
    std::string name;
    std::string return_type;
    std::vector<std::string> params;
    unsigned line_start;
    unsigned line_end;
    std::vector<VariableInfo> local_vars;
};

struct Finding {
    std::string severity;  // error, warning, info
    std::optional<unsigned> line;
    std::string message;
    std::string suggestion;
    std::string category;
};

struct ASTAnalysis {
    std::vector<FunctionInfo> functions;
    std::vector<VariableInfo> global_vars;
    std::vector<Finding> findings;

    std::string to_json() const;
};

struct FileAnalysis {
    std::string file_path;
    std::string language;
    ASTAnalysis analysis;
    std::string to_json() const;
};

std::optional<FileAnalysis> analyze_file(const std::string& file_path);
ASTAnalysis analyze_code(const std::string& code, const std::string& language);
