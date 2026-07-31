cmake_minimum_required(VERSION 3.16)
project(ast_analyzer LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

option(BUILD_PYTHON_BINDINGS "Build pybind11 Python bindings" ON)

set(LLVM_ROOT "" CACHE PATH "LLVM installation root directory")
if(NOT LLVM_ROOT)
    if(WIN32)
        set(LLVM_ROOT "C:/Program Files/LLVM")
    elseif(APPLE)
        set(LLVM_ROOT "/usr/local/opt/llvm")
    else()
        set(LLVM_ROOT "/usr/lib/llvm-18")
    endif()
endif()
include_directories("${LLVM_ROOT}/include")
link_directories("${LLVM_ROOT}/lib")

add_definitions(-D_CRT_SECURE_NO_WARNINGS)

set(SOURCES ast_analyzer.cpp)

add_library(ast_analyzer SHARED ${SOURCES})
set_target_properties(ast_analyzer PROPERTIES WINDOWS_EXPORT_ALL_SYMBOLS ON)
target_link_libraries(ast_analyzer libclang)

if(BUILD_PYTHON_BINDINGS)
    find_package(pybind11 CONFIG REQUIRED)
    pybind11_add_module(_ast_bindings bindings.cpp)
    target_link_libraries(_ast_bindings PRIVATE ast_analyzer)
endif()
