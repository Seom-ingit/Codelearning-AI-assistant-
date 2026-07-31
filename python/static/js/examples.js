// ═══ examples.js — 各语言示例代码（工具栏「示例」下拉） ═══

var SAMPLES = {
  cpp: [
    { name: '循环与函数', code: '#include <iostream>\n#include <vector>\n\nint findMax(const std::vector<int>& arr) {\n    int max = arr[0];\n    for (size_t i = 1; i < arr.size(); i++) {\n        if (arr[i] > max) max = arr[i];\n    }\n    return max;\n}\n\nint main() {\n    std::vector<int> data = {3, 1, 7, 2, 9, 4};\n    std::cout << "max = " << findMax(data) << std::endl;\n    return 0;\n}\n' },
    { name: '类与对象', code: '#include <iostream>\n#include <string>\n\nclass Student {\npublic:\n    Student(std::string name, int score) : name_(name), score_(score) {}\n    void show() const {\n        std::cout << name_ << ": " << score_ << std::endl;\n    }\nprivate:\n    std::string name_;\n    int score_;\n};\n\nint main() {\n    Student s("Alice", 95);\n    s.show();\n    return 0;\n}\n' },
  ],
  c: [
    { name: '指针与数组', code: '#include <stdio.h>\n\nint main() {\n    int arr[5] = {1, 2, 3, 4, 5};\n    int sum = 0;\n    int* p = arr;\n    for (int i = 0; i < 5; i++) {\n        sum += *(p + i);\n    }\n    printf("sum = %d\\n", sum);\n    return 0;\n}\n' },
  ],
  python: [
    { name: '列表与函数', code: 'def find_max(arr):\n    max_val = arr[0]\n    for x in arr:\n        if x > max_val:\n            max_val = x\n    return max_val\n\n\ndata = [3, 1, 7, 2, 9, 4]\nprint(f"max = {find_max(data)}")\n' },
    { name: '异步编程', code: 'import asyncio\n\n\nasync def fetch(url):\n    print(f"fetching {url}...")\n    await asyncio.sleep(1)\n    return f"data from {url}"\n\n\nasync def main():\n    results = await asyncio.gather(\n        fetch("a.com"), fetch("b.com"), fetch("c.com")\n    )\n    print(results)\n\n\nasyncio.run(main())\n' },
  ],
  javascript: [
    { name: 'Promise 与 async', code: 'function delay(ms) {\n  return new Promise((resolve) => setTimeout(resolve, ms));\n}\n\nasync function run() {\n  console.log("start");\n  await delay(500);\n  console.log("after 500ms");\n}\n\nrun();\n' },
    { name: '数组高阶函数', code: 'const data = [1, 2, 3, 4, 5];\nconst doubled = data.map((x) => x * 2);\nconst evens = data.filter((x) => x % 2 === 0);\nconst total = data.reduce((acc, x) => acc + x, 0);\n\nconsole.log({ doubled, evens, total });\n' },
  ],
  go: [
    { name: 'Goroutine 并发', code: 'package main\n\nimport (\n\t"fmt"\n\t"sync"\n)\n\nfunc main() {\n\tvar wg sync.WaitGroup\n\tfor i := 1; i <= 3; i++ {\n\t\twg.Add(1)\n\t\tgo func(n int) {\n\t\t\tdefer wg.Done()\n\t\t\tfmt.Println("worker", n)\n\t\t}(i)\n\t}\n\twg.Wait()\n}\n' },
  ],
  rust: [
    { name: '所有权与借用', code: 'fn main() {\n    let s = String::from("hello");\n    let len = string_len(&s);\n    println!("{} length is {}", s, len);\n}\n\nfn string_len(s: &String) -> usize {\n    s.len()\n}\n' },
  ],
  java: [
    { name: '类与集合', code: 'import java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        List<String> names = new ArrayList<>(List.of("Alice", "Bob", "Carol"));\n        names.forEach(n -> System.out.println(n.toUpperCase()));\n    }\n}\n' },
  ],
};

export function getSamples(lang) {
  return SAMPLES[lang] || [];
}
