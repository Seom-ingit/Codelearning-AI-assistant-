def ext_to_lang(ext: str) -> str:
    mapping = {
        "py": "python", "cpp": "cpp", "cc": "cpp", "cxx": "cpp",
        "c": "c", "h": "c", "hpp": "cpp", "hxx": "cpp",
        "js": "javascript", "ts": "typescript", "go": "go",
        "rs": "rust", "java": "java", "rb": "ruby", "swift": "swift",
        "kt": "kotlin", "cs": "csharp", "php": "php", "sh": "bash",
        "sql": "sql", "html": "html", "css": "css", "json": "json",
        "yaml": "yaml", "yml": "yaml", "toml": "toml",
    }
    return mapping.get(ext, ext)