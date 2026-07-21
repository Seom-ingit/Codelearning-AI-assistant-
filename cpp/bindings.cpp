#include <pybind11/pybind11.h>
#include <pybind11/stl.h>

#include "ast_analyzer.h"

namespace py = pybind11;

PYBIND11_MODULE(_ast_bindings, m) {
    m.doc() = "C++ AST analysis engine for code review";

    py::class_<VariableInfo>(m, "VariableInfo")
        .def_readonly("name", &VariableInfo::name)
        .def_readonly("type", &VariableInfo::type)
        .def_readonly("line", &VariableInfo::line)
        .def_readonly("initialized", &VariableInfo::initialized);

    py::class_<FunctionInfo>(m, "FunctionInfo")
        .def_readonly("name", &FunctionInfo::name)
        .def_readonly("return_type", &FunctionInfo::return_type)
        .def_readonly("params", &FunctionInfo::params)
        .def_readonly("line_start", &FunctionInfo::line_start)
        .def_readonly("line_end", &FunctionInfo::line_end)
        .def_readonly("local_vars", &FunctionInfo::local_vars);

    py::class_<Finding>(m, "Finding")
        .def_readonly("severity", &Finding::severity)
        .def_readonly("line", &Finding::line)
        .def_readonly("message", &Finding::message)
        .def_readonly("suggestion", &Finding::suggestion)
        .def_readonly("category", &Finding::category);

    py::class_<ASTAnalysis>(m, "ASTAnalysis")
        .def_readonly("functions", &ASTAnalysis::functions)
        .def_readonly("global_vars", &ASTAnalysis::global_vars)
        .def_readonly("findings", &ASTAnalysis::findings)
        .def("to_json", &ASTAnalysis::to_json);

    py::class_<FileAnalysis>(m, "FileAnalysis")
        .def_readonly("file_path", &FileAnalysis::file_path)
        .def_readonly("language", &FileAnalysis::language)
        .def_readonly("analysis", &FileAnalysis::analysis)
        .def("to_json", &FileAnalysis::to_json);

    m.def("analyze_file", &analyze_file, "Analyze a C/C++ source file");
    m.def("analyze_code", &analyze_code, "Analyze a C/C++ code string");
}
