#include "ast_analyzer.h"

#include <clang-c/Index.h>
#include <cstdio>
#include <cstring>
#include <sstream>
#include <string>
#include <vector>

namespace {

struct VisitorContext {
    ASTAnalysis* result;
    std::vector<std::string>* function_stack;
};

std::string cxstr_to_string(CXString s) {
    std::string result = clang_getCString(s);
    clang_disposeString(s);
    return result;
}

enum CXChildVisitResult cursor_visitor(CXCursor cursor, CXCursor parent,
                                       CXClientData client_data) {
    auto* ctx = static_cast<VisitorContext*>(client_data);
    auto* result = ctx->result;

    CXCursorKind kind = clang_getCursorKind(cursor);
    CXSourceLocation loc = clang_getCursorLocation(cursor);
    unsigned line = 0, col = 0;
    clang_getSpellingLocation(loc, nullptr, &line, &col, nullptr);

    if (kind == CXCursor_FunctionDecl || kind == CXCursor_CXXMethod) {
        // Only include functions from the main file
        if (!clang_Location_isFromMainFile(loc)) {
            return CXChildVisit_Continue;
        }
        FunctionInfo func;
        func.name = cxstr_to_string(clang_getCursorSpelling(cursor));
        func.return_type = cxstr_to_string(
            clang_getTypeSpelling(clang_getCursorResultType(cursor)));
        func.line_start = line;
        func.line_end = line;  // C API doesn't easily give end line

        int num_args = clang_Cursor_getNumArguments(cursor);
        for (int i = 0; i < num_args; i++) {
            CXCursor arg = clang_Cursor_getArgument(cursor, i);
            std::string arg_type = cxstr_to_string(
                clang_getTypeSpelling(clang_getCursorType(arg)));
            std::string arg_name = cxstr_to_string(clang_getCursorSpelling(arg));
            func.params.push_back(arg_type + " " + arg_name);
        }

        // Check for uninitialized return in void functions
        if (func.return_type != "void" && !func.return_type.empty()) {
            CXType return_type = clang_getCursorResultType(cursor);
            if (return_type.kind != CXType_Void) {
                // We'll let clang diagnostics handle most issues
            }
        }

        result->functions.push_back(std::move(func));
    }

    if (kind == CXCursor_VarDecl) {
        if (!clang_Location_isFromMainFile(loc)) {
            return CXChildVisit_Continue;
        }
        VariableInfo var;
        var.name = cxstr_to_string(clang_getCursorSpelling(cursor));
        var.type = cxstr_to_string(
            clang_getTypeSpelling(clang_getCursorType(cursor)));
        var.line = line;

        // Check if variable has initializer
        CXSourceRange range = clang_getCursorExtent(cursor);
        std::string spelling = cxstr_to_string(
            clang_getCursorSpelling(cursor));

        // For global vars
        if (clang_getCursorLinkage(cursor) == CXLinkage_External ||
            clang_Location_isFromMainFile(loc)) {
            var.initialized = false;  // Heuristic: check diagnostics for this
            result->global_vars.push_back(std::move(var));
        }
    }

    return CXChildVisit_Recurse;
}

std::string escape_json(const std::string& s) {
    std::string out;
    out.reserve(s.size());
    for (char c : s) {
        switch (c) {
            case '"':  out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            case '\n': out += "\\n"; break;
            case '\r': out += "\\r"; break;
            case '\t': out += "\\t"; break;
            default:   out += c;
        }
    }
    return out;
}

}  // namespace

std::string ASTAnalysis::to_json() const {
    std::ostringstream os;
    os << "{";

    os << "\"functions\":[";
    for (size_t i = 0; i < functions.size(); ++i) {
        if (i > 0) os << ",";
        os << "{\"name\":\"" << escape_json(functions[i].name) << "\"";
        os << ",\"return_type\":\"" << escape_json(functions[i].return_type) << "\"";
        os << ",\"line_start\":" << functions[i].line_start;
        os << ",\"line_end\":" << functions[i].line_end;
        os << ",\"params\":[";
        for (size_t j = 0; j < functions[i].params.size(); ++j) {
            if (j > 0) os << ",";
            os << "\"" << escape_json(functions[i].params[j]) << "\"";
        }
        os << "]}";
    }
    os << "],";

    os << "\"global_vars\":[";
    for (size_t i = 0; i < global_vars.size(); ++i) {
        if (i > 0) os << ",";
        os << "{\"name\":\"" << escape_json(global_vars[i].name) << "\"";
        os << ",\"type\":\"" << escape_json(global_vars[i].type) << "\"";
        os << ",\"line\":" << global_vars[i].line;
        os << ",\"initialized\":" << (global_vars[i].initialized ? "true" : "false");
        os << "}";
    }
    os << "],";

    os << "\"findings\":[";
    for (size_t i = 0; i < findings.size(); ++i) {
        if (i > 0) os << ",";
        os << "{\"severity\":\"" << escape_json(findings[i].severity) << "\"";
        os << ",\"line\":";
        if (findings[i].line.has_value()) {
            os << findings[i].line.value();
        } else {
            os << "null";
        }
        os << ",\"message\":\"" << escape_json(findings[i].message) << "\"";
        os << ",\"suggestion\":\"" << escape_json(findings[i].suggestion) << "\"";
        os << ",\"category\":\"" << escape_json(findings[i].category) << "\"";
        os << "}";
    }
    os << "]";
    os << "}";
    return os.str();
}

std::string FileAnalysis::to_json() const {
    std::ostringstream os;
    os << "{";
    os << "\"file_path\":\"" << escape_json(file_path) << "\"";
    os << ",\"language\":\"" << escape_json(language) << "\"";
    os << ",\"analysis\":" << analysis.to_json();
    os << "}";
    return os.str();
}

std::optional<FileAnalysis> analyze_file(const std::string& file_path) {
    CXIndex index = clang_createIndex(0, 0);
    if (!index) return std::nullopt;

    const char* args[] = {"-std=c++17", "-Wall", "-Wextra"};
    int num_args = 3;

    CXTranslationUnit tu = nullptr;
    CXErrorCode err = clang_parseTranslationUnit2(
        index, file_path.c_str(), args, num_args, nullptr, 0,
        CXTranslationUnit_None, &tu);

    if (err != CXError_Success || !tu) {
        clang_disposeIndex(index);
        return std::nullopt;
    }

    FileAnalysis result;
    result.file_path = file_path;
    result.language = "cpp";

    ASTAnalysis ast;
    std::vector<std::string> func_stack;
    VisitorContext ctx{&ast, &func_stack};

    CXCursor root = clang_getTranslationUnitCursor(tu);
    clang_visitChildren(root, cursor_visitor, &ctx);

    // Collect diagnostics
    int num_diags = clang_getNumDiagnostics(tu);
    for (int i = 0; i < num_diags; ++i) {
        CXDiagnostic diag = clang_getDiagnostic(tu, i);
        CXDiagnosticSeverity sev = clang_getDiagnosticSeverity(diag);

        Finding f;
        switch (sev) {
            case CXDiagnostic_Error:
            case CXDiagnostic_Fatal:
                f.severity = "error"; break;
            case CXDiagnostic_Warning:
                f.severity = "warning"; break;
            default:
                f.severity = "info"; break;
        }

        CXSourceLocation diag_loc = clang_getDiagnosticLocation(diag);
        unsigned dline = 0;
        clang_getSpellingLocation(diag_loc, nullptr, &dline, nullptr, nullptr);
        f.line = dline > 0 ? std::optional<unsigned>(dline) : std::nullopt;

        f.message = cxstr_to_string(clang_getDiagnosticSpelling(diag));
        f.category = "syntax";

        // Suggest fix for common issues
        if (f.message.find("uninitialized") != std::string::npos) {
            f.suggestion = "Initialize the variable before use";
        } else if (f.message.find("comparison") != std::string::npos &&
                   f.message.find("signed") != std::string::npos) {
            f.suggestion = "Consider using std::size_t for size comparisons";
        }

        ast.findings.push_back(std::move(f));
        clang_disposeDiagnostic(diag);
    }

    result.analysis = std::move(ast);

    clang_disposeTranslationUnit(tu);
    clang_disposeIndex(index);

    return result;
}

ASTAnalysis analyze_code(const std::string& code, const std::string& language) {
    if (language != "c" && language != "cpp" && language != "cc" &&
        language != "cxx" && language != "h" && language != "hpp") {
        ASTAnalysis empty;
        empty.findings.push_back(
            {"info", std::nullopt,
             "Only C/C++ is supported by the AST engine",
             "", "info"});
        return empty;
    }

    CXIndex index = clang_createIndex(0, 0);
    if (!index) {
        ASTAnalysis empty;
        empty.findings.push_back(
            {"error", std::nullopt, "Failed to create clang index", "", "syntax"});
        return empty;
    }

    const char* args[] = {"-std=c++17", "-Wall", "-Wextra"};
    int num_args = 3;

    // Create unsaved file
    CXUnsavedFile unsaved;
    unsaved.Filename = "input.cpp";
    unsaved.Contents = code.c_str();
    unsaved.Length = code.size();

    CXTranslationUnit tu = nullptr;
    CXErrorCode err = clang_parseTranslationUnit2(
        index, "input.cpp", args, num_args, &unsaved, 1,
        CXTranslationUnit_None, &tu);

    if (err != CXError_Success || !tu) {
        clang_disposeIndex(index);
        ASTAnalysis empty;
        empty.findings.push_back(
            {"error", std::nullopt, "Failed to parse code", "", "syntax"});
        return empty;
    }

    ASTAnalysis ast;
    std::vector<std::string> func_stack;
    VisitorContext ctx{&ast, &func_stack};

    CXCursor root = clang_getTranslationUnitCursor(tu);
    clang_visitChildren(root, cursor_visitor, &ctx);

    // Diagnostics
    int num_diags = clang_getNumDiagnostics(tu);
    for (int i = 0; i < num_diags; ++i) {
        CXDiagnostic diag = clang_getDiagnostic(tu, i);
        CXDiagnosticSeverity sev = clang_getDiagnosticSeverity(diag);

        Finding f;
        switch (sev) {
            case CXDiagnostic_Error:
            case CXDiagnostic_Fatal:
                f.severity = "error"; break;
            case CXDiagnostic_Warning:
                f.severity = "warning"; break;
            default:
                f.severity = "info"; break;
        }

        CXSourceLocation diag_loc = clang_getDiagnosticLocation(diag);
        unsigned dline = 0;
        clang_getSpellingLocation(diag_loc, nullptr, &dline, nullptr, nullptr);
        f.line = dline > 0 ? std::optional<unsigned>(dline) : std::nullopt;

        f.message = cxstr_to_string(clang_getDiagnosticSpelling(diag));
        f.category = "syntax";
        ast.findings.push_back(std::move(f));
        clang_disposeDiagnostic(diag);
    }

    clang_disposeTranslationUnit(tu);
    clang_disposeIndex(index);

    return ast;
}
