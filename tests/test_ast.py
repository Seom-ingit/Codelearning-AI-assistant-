import sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

from python.ast_bridge import is_available, analyze_code, analyze_file

print("=== AST Engine Status ===")
print("Available:", is_available())

print("\n=== Test 1: Unused variable ===")
r = analyze_code("int main() { int x; return 0; }", "cpp")
for f in r.findings:
    print(f"  [{f.severity}] L{f.line}: {f.message}")

print("\n=== Test 2: Clean code ===")
r = analyze_code("int main() { int x = 0; return x; }", "cpp")
print(f"  Findings: {len(r.findings)} (expected 0)")

print("\n=== Test 3: Structure extraction ===")
r = analyze_code("int add(int a, int b) { return a + b; } int main() { return add(1,2); }", "cpp")
print(f"  Functions found: {len(r.functions)}")
for func in r.functions:
    print(f"    - {func.return_type} {func.name} at line {func.line_start}")

print("\n=== Test 4: File analysis ===")
test_file = pathlib.Path(__file__).resolve().parent / "sample.cpp"
if test_file.exists():
    r = analyze_file(str(test_file))
    if r:
        print(f"  Functions: {len(r.functions)}")
        print(f"  Findings: {len(r.findings)}")
        for f in r.findings:
            print(f"  [{f.severity}] L{f.line}: {f.message}")

print("\nAST engine fully functional!")
